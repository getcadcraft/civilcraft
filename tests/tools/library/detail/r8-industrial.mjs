/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, industrial design: 133 more consumer products, handheld devices, packaging and enclosures. Original geometry; generic designed forms by type and size.
 *  Units inside build(): millimetres, z up, plan front at -Y, back at y = 0. Variant sizes are written in inches. */
import { fam } from './r4-kit.mjs';
import { tube as TUBE, ellipsoid as ELL, box as BOX } from './com-core.mjs';

const m = Math, TAU = m.PI * 2, IN = 25.4;
const R1 = (n) => m.round(n * 10) / 10;
/** variant row, sizes in inches (w, d, h) */
const VI = (label, w, d, h, p = {}) => [label, w, d, h, 0, p];

// ------------------------------------------------------------------------------------------ mesh helpers
const rotX = (t, g) => { const c = m.cos(g), s = m.sin(g); return t.map((q) => q.map(([x, y, z]) => [x, y * c - z * s, y * s + z * c])); };
const rotY = (t, g) => { const c = m.cos(g), s = m.sin(g); return t.map((q) => q.map(([x, y, z]) => [x * c + z * s, y, -x * s + z * c])); };
const mv = (t, dx, dy, dz) => t.map((q) => q.map(([x, y, z]) => [x + dx, y + dy, z + dz]));
function frustum(pa, za, pb, zb) {
  const t = [], n = pa.length;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push([[...pa[i], za], [...pa[j], za], [...pb[j], zb]], [[...pa[i], za], [...pb[j], zb], [...pb[i], zb]]); }
  for (const [p, z] of [[pa, za], [pb, zb]]) { const c = [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n, z]; for (let i = 0; i < n; i++) t.push([c, [...p[i], z], [...p[(i + 1) % n], z]]); }
  return t;
}
/** rounded-rectangle outline centred on (cx, cy) */
function rrPoly(cx, cy, w, d, r, n = 3) {
  r = m.min(r, w / 2 - 0.01, d / 2 - 0.01); const pts = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= n; i++) { const g = ((a0 + (90 * i) / n) * m.PI) / 180; pts.push([cx + sx * (w / 2 - r) + (r * m.cos(g)) * 1 * (sx < 0 ? 1 : 1) * 0 + r * m.cos(g) * 0 + (sx > 0 ? r * m.cos(g) - 0 : r * m.cos(g)) * 0, 0]); pts.pop(); pts.push([cx + (sx * (w / 2 - r)) + r * m.cos(g) * 1, cy + sy * (d / 2 - r) + r * m.sin(g)]); }
  return pts;
}
/** a rounded body with a softened top edge: full size to z1-f, then a bevel in to a smaller outline */
function soft(a, cx, cy, w, d, r, z0, z1, f = 3, fb = 0) {
  const full = rrPoly(cx, cy, w, d, r), top = rrPoly(cx, cy, w - 2 * f, d - 2 * f, m.max(0.5, r - f * 0.5)), bot = rrPoly(cx, cy, w - 2 * fb, d - 2 * fb, m.max(0.5, r - fb * 0.5));
  if (fb) a.add(frustum(bot, z0, full, z0 + fb)); a.add(frustum(full, z0 + fb, full, z1 - f)); a.add(frustum(full, z1 - f, top, z1));
  return a;
}
const planRR = (a, cx, cy, w, d, r, layer = 'EQUIP') => a.poly(rrPoly(cx, cy, w, d, r), layer);
/** lathe about a vertical axis: pts [[z, r], …] */
const lathe = (a, cx, cy, pts, seg = 20) => a.add(TUBE(pts.map(([z]) => [cx, cy, z]), pts.map(([, r]) => r), seg));
function torus(R, r, n = 20, seg = 6) { const pts = [], rads = []; for (let i = 0; i <= n; i++) { const g = (i / n) * TAU; pts.push([R * m.cos(g), R * m.sin(g), 0]); rads.push(r); } return TUBE(pts, rads, seg); }
/** extrude a convex [x, z] polygon along Y between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a screw head seen from the front (cylinder with a slot) at (x, z) on the plane y */
function screwY(a, x, z, y, r = 3, h = 1.6, dir = -1) { a.ycyl(dir < 0 ? y - h : y, dir < 0 ? y : y + h, x, z, r, 10); a.box(x - r * 0.8, dir < 0 ? y - h - 0.3 : y + h, z - 0.4, x + r * 0.8, dir < 0 ? y - h : y + h + 0.3, z + 0.4); }
/** a slot-grille on the front plane: n slots */
/** how far a face detail should stand proud so it reads in an elevation: scales with the object */
const pd = (a) => m.max(2.6, 0.0035 * m.max(a.W, a.D, a.H));
const slotsY = (a, x0, x1, z0, z1, y, n, w = 1.4) => { for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / n; a.box(x - w / 2, y - pd(a), z0, x + w / 2, y, z1); } };
/** rows and columns of small round buttons on the front plane */
function buttonsY(a, x0, x1, z0, z1, y, cols, rows, r = 3, h = 1.6, sq = false) {
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / cols, z = z0 + ((z1 - z0) * (j + 0.5)) / rows; if (sq) a.box(x - r, y - m.max(h, pd(a)), z - r * 0.8, x + r, y, z + r * 0.8); else a.ycyl(y - m.max(h, pd(a)), y, x, z, r, 10); }
}
const mm = (inch) => inch * IN;
/** a ring in the XZ plane (facing Y) */
const ringXZ = (a, cx, y, z, r, tr = 0.6, n = 28) => a.add(mv(rotX(torus(r, tr, n, 4), m.PI / 2), cx, y, z));
/** a flat polygon [x, z] rotated about (cx, cz) and extruded along Y */
const bladeY = (a, cx, cz, ang, r0, r1, w0, w1, y0, y1) => {
  const c = m.cos(ang), s = m.sin(ang), P = (r, t) => [cx + c * r - s * t, cz + s * r + c * t];
  return prismY(a, [P(r0, -w0), P(r1, -w1), P(r1, w1), P(r0, w0)], y0, y1);
};
const circY = (a, cx, y0, y1, z, r, seg = 20) => a.ycyl(y0, y1, cx, z, r, seg);
const VZ = (label, w, d, h, z, p = {}) => [label, w, d, h, z, p];

/** extrude a convex [y, z] polygon along X between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) a.t.push([[x0, poly[0][0], poly[0][1]], [x0, poly[i][0], poly[i][1]], [x0, poly[i + 1][0], poly[i + 1][1]]], [[x1, poly[0][0], poly[0][1]], [x1, poly[i + 1][0], poly[i + 1][1]], [x1, poly[i][0], poly[i][1]]]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, p[0], p[1]], [x1, p[0], p[1]], [x1, q[0], q[1]]], [[x0, p[0], p[1]], [x1, q[0], q[1]], [x0, q[0], q[1]]]); }
  return a;
}
/** ring in the YZ plane (facing X) */
const ringYZ = (a, x, cy, z, r, tr = 0.6, n = 24) => a.add(mv(rotY(torus(r, tr, n, 4), m.PI / 2), x, cy, z));
/** arc as a tube in the XZ plane about (cx, y, cz): angles in radians */
const arcXZ = (a, cx, y, cz, r, g0, g1, tr = 1, n = 14) => { const p = [], rr = []; for (let i = 0; i <= n; i++) { const g = g0 + ((g1 - g0) * i) / n; p.push([cx + r * m.cos(g), y, cz + r * m.sin(g)]); rr.push(tr); } return a.tube(p, rr, 6); };
const sym = (cx, d) => [cx - d, cx + d];

// ================================================================================================ PRODUCTS
/** slow cooker: oval or round base, pot rim, glass lid, handles, dial */
function slowCooker(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, W = a.W, D = a.D, H = a.H, r = v.round ? W * 0.48 : D * 0.4;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(cx + sx * W * 0.34, cy + sy * D * 0.34, z0, z0 + 4, 5, 8);
  soft(a, cx, cy, W * 0.92, D * 0.92, r, z0 + 4, z0 + H * 0.54, 4, 2);
  soft(a, cx, cy, W * 0.84, D * 0.84, r * 0.9, z0 + H * 0.54, z0 + H * 0.6, 2);
  a.box(cx - W * 0.46, cy - D * 0.12, z0 + H * 0.32, cx - W * 0.5 + 0.1, cy + D * 0.12, z0 + H * 0.44); a.box(cx + W * 0.5 - 0.1, cy - D * 0.12, z0 + H * 0.32, cx + W * 0.46, cy + D * 0.12, z0 + H * 0.44);
  for (const s of [-1, 1]) a.box(cx + s * W * 0.43 - 1.5, cy - D * 0.1, z0 + H * 0.24, cx + s * W * 0.5, cy + D * 0.1, z0 + H * 0.5);   // side handles
  a.ell(cx, cy, z0 + H * 0.6, W * 0.4, D * 0.4, H * 0.32, 24, 10);                                    // glass dome lid
  a.add(mv(rotX(torus(W * 0.4, 1.4, 28, 4), 0), 0, 0, 0).map((q) => q.map(([x, y, z]) => [cx + x, cy + y * (D / W), z0 + H * 0.61])));
  a.cyl(cx, cy, z0 + H * 0.9, z0 + H, W * 0.035, 10); a.ell(cx, cy, z0 + H * 0.97, W * 0.06, W * 0.06, H * 0.03, 12, 6);   // lid knob
  a.ycyl(a.YF - 3, a.YF, cx - W * 0.2, z0 + H * 0.32, W * 0.055, 14); a.ycyl(a.YF - 2, a.YF, cx - W * 0.2, z0 + H * 0.32, W * 0.035, 10);   // dial
  a.ycyl(a.YF - 2, a.YF, cx + W * 0.2, z0 + H * 0.32, 3.2, 10);   // lamp
  a.box(cx - W * 0.1, a.YF - 2, z0 + H * 0.12, cx + W * 0.1, a.YF, z0 + H * 0.2);   // label strip
  planRR(a, cx, cy, W * 0.92, D * 0.92, r); a.poly(rrPoly(cx, cy, W * 0.7, D * 0.7, r * 0.8), 'EQUIP-DETAIL'); a.circ(cx, cy, W * 0.035, 'EQUIP-DETAIL');
  a.log(`Added the footed ${v.round ? 'round' : 'oval'} base with a pot rim, side handles, a glass dome lid with knob, a dial and a lamp (plan and 3D).`);
}
/** hand mixer standing on its heel with two wire beaters */
function handMixer(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, bz = z0 + H * 0.4;
  soft(a, cx, cy, W * 0.94, D * 0.94, D * 0.3, bz, z0 + H * 0.84, 5, 3);
  soft(a, cx, yB - D * 0.3, W * 0.5, D * 0.5, D * 0.14, z0, bz + 2, 3);                                  // heel rest
  a.tube([[cx, yB - D * 0.12, z0 + H * 0.82], [cx, yB - D * 0.14, z0 + H * 0.98], [cx, cy + D * 0.1, z0 + H], [cx, yF + D * 0.2, z0 + H * 0.9], [cx, yF + D * 0.22, z0 + H * 0.82]], [D * 0.1, D * 0.1, D * 0.1, D * 0.1, D * 0.1], 10);   // grip arch
  for (const s of [-1, 1]) {
    const x = cx + s * W * 0.26, R = m.min(W * 0.2, H * 0.17), zc = z0 + R + 3;
    a.cyl(x, cy + D * 0.08, zc, bz + 1, 2.3, 8); a.cyl(x, cy + D * 0.08, bz - 3, bz + 1, 4.2, 10);
    a.add(mv(rotX(torus(R, 1, 18, 4), m.PI / 2), x, cy + D * 0.08, zc)); a.add(mv(rotY(torus(R, 1, 18, 4), m.PI / 2), x, cy + D * 0.08, zc));
    a.add(mv(rotX(torus(R * 0.55, 0.9, 14, 4), m.PI / 2), x, cy + D * 0.08, zc - R * 0.2));
  }
  a.box(cx - W * 0.14, yF + D * 0.22, z0 + H * 0.84, cx + W * 0.14, yF + D * 0.36, z0 + H * 0.88);          // speed slider track
  for (let k = 0; k < v.speeds; k++) a.box(cx - W * 0.14 + (W * 0.28 * k) / (v.speeds - 1 || 1) - 0.7, yF + D * 0.2, z0 + H * 0.88, cx - W * 0.14 + (W * 0.28 * k) / (v.speeds - 1 || 1) + 0.7, yF + D * 0.38, z0 + H * 0.9);
  a.box(cx + W * 0.2, yF + D * 0.2, z0 + H * 0.84, cx + W * 0.34, yF + D * 0.36, z0 + H * 0.9);              // eject button
  if (v.turbo) a.ycyl(yF - 1, yF + 1, cx, z0 + H * 0.56, 5, 10);
  a.tube([[cx, yB, z0 + H * 0.3], [cx + W * 0.2, yB + 0, z0 + H * 0.18]], [2, 2], 6);
  planRR(a, cx, cy, W * 0.94, D * 0.94, D * 0.3); a.circ(cx - W * 0.26, cy + D * 0.08, m.min(W * 0.2, H * 0.17), 'EQUIP-DETAIL'); a.circ(cx + W * 0.26, cy + D * 0.08, m.min(W * 0.2, H * 0.17), 'EQUIP-DETAIL');
  a.log(`Added the softened motor body with a heel rest, a grip arch, two wire beaters with crossed loops, a ${v.speeds} step speed slider${v.turbo ? ', a turbo button' : ''} and an eject button (plan and 3D).`);
}
/** wall clock: round or square case with a bezel, hour marks and hands */
function wallClock(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, H = a.H, yF = a.YF, yB = a.YB, R = m.min(W, H) / 2, zc = z0 + H / 2, D = a.D;
  if (v.sq) { a.box(cx - W / 2, yF + 3, z0, cx + W / 2, yB, z0 + H); a.frame(cx - W / 2, z0, cx + W / 2, z0 + H, yF, yF + 6, W * 0.07); }
  else { a.ycyl(yF + 3, yB, cx, zc, R, 40); a.add(mv(rotX(torus(R * 0.96, R * 0.05, 40, 6), m.PI / 2), cx, yF + 3, zc)); }
  a.ycyl(yF + 4, yF + 5.5, cx, zc, R * (v.sq ? 0.8 : 0.9), 36);
  for (let k = 0; k < 12; k++) { const g = (k / 12) * TAU; const big = k % 3 === 0; bladeY(a, cx, zc, g, R * (big ? 0.66 : 0.72), R * 0.8, big ? R * 0.035 : R * 0.018, big ? R * 0.035 : R * 0.018, yF + 2.4, yF + 4); }
  bladeY(a, cx, zc, 1.9, 0, R * 0.46, R * 0.04, R * 0.012, yF + 0.6, yF + 2.2); bladeY(a, cx, zc, 0.5, 0, R * 0.64, R * 0.03, R * 0.01, yF + 0.2, yF + 1.8);
  a.ycyl(yF - 0.2, yF + 3, cx, zc, R * 0.05, 12);
  a.cyl(cx, yB - 2, z0 + H * 0.86, z0 + H * 0.96, 2.6, 8); a.box(cx - 8, yB - 5, z0 + H * 0.92, cx + 8, yB - 2, z0 + H * 0.96);   // hanging bracket
  a.rect(cx - W / 2, yF, cx + W / 2, yB); a.rect(cx - W * 0.42, yF + 3, cx + W * 0.42, yB - 3, 'EQUIP-DETAIL');
  a.log(`Added a ${v.sq ? 'square' : 'round'} deep case with a bezel, a face with twelve hour marks, hour and minute hands, a second hand cap and a hanging bracket (plan and 3D).`);
}
/** manual pepper mill: tapering turned body, wing top, optional crank */
function pepperMill(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.D / 2 * 0.98;
  a.cyl(cx, cy, z0, z0 + H * 0.04, r * 0.82, 20);
  lathe(a, cx, cy, [[z0 + H * 0.04, r * 0.84], [z0 + H * 0.08, r * 0.96], [z0 + H * 0.2, r * 0.8], [z0 + H * 0.4, r * 0.64], [z0 + H * 0.58, r * 0.7], [z0 + H * 0.78, r * 0.9], [z0 + H * 0.86, r * 0.96]], 24);
  for (const f of [0.3, 0.47]) a.add(mv(torus(r * (f > 0.4 ? 0.68 : 0.7), 1.1, 24, 4), cx, cy, z0 + H * f));
  a.cyl(cx, cy, z0 + H * 0.86, z0 + H * 0.9, r * 0.98, 24);
  a.cone(cx, cy, z0 + H * 0.9, z0 + H * 0.95, r * 0.62, r * 0.5, 20);
  if (v.crank) { a.cyl(cx, cy, z0 + H * 0.95, z0 + H * 0.985, r * 0.2, 10); a.tube([[cx, cy, z0 + H * 0.985], [cx + r * 1.3, cy, z0 + H * 0.985], [cx + r * 1.3, cy, z0 + H * 0.93]], [2, 2, 2], 6); a.ell(cx + r * 1.3, cy, z0 + H * 0.92, 4.5, 4.5, 7, 10, 6); }
  else { a.ell(cx, cy, z0 + H * 0.965, r * 0.5, r * 0.5, H * 0.035, 18, 8); a.box(cx - r * 0.5, cy - 2, z0 + H * 0.96, cx + r * 0.5, cy + 2, z0 + H * 0.995); }
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.5, 'EQUIP-DETAIL');
  a.log(`Added the turned body with a base cap, grip rings and a collar${v.crank ? ', and a crank arm with a knob on top' : ', and a domed grinding knob with a wing bar'} (plan and 3D).`);
}
/** table lamp: round ceramic base, neck, slatted drum shade, bulb */
function slatLamp(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, W = a.W, H = a.H, R = W / 2 - 1, br = R * 0.36, sz0 = z0 + H * 0.42, sz1 = z0 + H;
  a.cyl(cx, cy, z0, z0 + 3, br * 0.8, 20);
  a.ell(cx, cy, z0 + H * 0.17, br, br, H * 0.15, 20, 10);
  a.cyl(cx, cy, z0 + H * 0.3, sz0 + 2, br * 0.2, 12); a.cone(cx, cy, z0 + H * 0.28, z0 + H * 0.33, br * 0.36, br * 0.2, 12);
  a.cyl(cx, cy, sz0 + 2, sz0 + 12, 8, 12); a.ell(cx, cy, sz0 + H * 0.2, 25, 25, H * 0.07, 12, 8);          // socket, bulb
  const rb = R * v.taper, rt = R;
  a.add(mv(torus(rb, 1.2, 28, 4), cx, cy, sz0)); a.add(mv(torus(rt, 1.2, 28, 4), cx, cy, sz1 - 1));
  for (let k = 0; k < 28; k++) { const g = (k / 28) * TAU; a.tube([[cx + rb * m.cos(g), cy + rb * m.sin(g), sz0], [cx + rt * m.cos(g), cy + rt * m.sin(g), sz1 - 1]], [1.1, 1.1], 4); }
  for (const g of [0, 2.1, 4.2]) a.tube([[cx, cy, sz0 + 6], [cx + rb * 0.99 * m.cos(g), cy + rb * 0.99 * m.sin(g), sz0]], [0.8, 0.8], 4);
  a.cyl(cx, cy, sz1 - 1, sz1 + 0.0, R * 0.05, 8);
  a.box(cx + br * 0.6, cy - 2, z0 + H * 0.3, cx + br * 0.95, cy + 2, z0 + H * 0.34);
  a.tube([[cx - br * 0.9, cy, z0 + 3], [cx - br * 1.3, cy + br * 1.2, z0 + 3], [cx - br * 1.2, a.YB - 1, z0 + 3]], [1.8, 1.8, 1.8], 6);
  a.circ(cx, cy, R); a.circ(cx, cy, br, 'EQUIP-DETAIL'); a.circ(cx, cy, rb, 'EQUIP-DETAIL');
  a.log('Added a ceramic round base, a stem with a socket and bulb, a drum shade made of rings and 28 slats, cross spokes, a switch and a cord (plan and 3D).');
}
/** wall soap dispenser with window and push lever or sensor */
function soapDispenser(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB;
  a.box(cx - W * 0.4, yB - 6, z0 + H * 0.06, cx + W * 0.4, yB, z0 + H * 0.96);                          // back plate
  soft(a, cx, a.cy + 3, W * 0.98, D - 6, 12, z0 + H * 0.14, z0 + H * 0.92, 4, 3);
  a.box(cx - W * 0.12, yF - 0.3, z0 + H * 0.3, cx + W * 0.12, yF + 2.4, z0 + H * 0.84);                  // level window
  a.cyl(cx, a.cy + 3, z0 + H * 0.92, z0 + H, W * 0.16, 14);                                               // fill cap
  a.cyl(cx, yF + D * 0.28, z0 + H * 0.05, z0 + H * 0.16, 5, 10);                                          // nozzle
  a.box(cx - W * 0.22, yF + D * 0.1, z0, cx + W * 0.22, yF + D * 0.5, z0 + H * 0.05);                      // drip tray
  if (v.sensor) { a.ycyl(yF - 2.4, yF + 1, cx, z0 + H * 0.2, 5, 12); a.ycyl(yF - 1.8, yF + 1, cx - W * 0.28, z0 + H * 0.2, 2.2, 8); }
  else { prismY(a, [[cx - W * 0.3, z0 + H * 0.05], [cx + W * 0.3, z0 + H * 0.05], [cx + W * 0.3, z0 + H * 0.2], [cx - W * 0.3, z0 + H * 0.2]], yF - 4, yF + 4); a.box(cx - W * 0.3, yF - 8, z0 + H * 0.1, cx + W * 0.3, yF - 3, z0 + H * 0.2); }
  for (const s of [-1, 1]) a.ycyl(yB - 7, yB, cx + s * W * 0.32, z0 + H * 0.88, 2.4, 8);
  planRR(a, cx, a.cy + 3, W * 0.98, D - 6, 12); a.rect(cx - W * 0.4, yB - 6, cx + W * 0.4, yB, 'EQUIP-DETAIL');
  a.log(`Added the back plate with screw bosses, a softened tank with a level window and fill cap, a nozzle with drip tray and ${v.sensor ? 'a round sensor eye with a lamp' : 'a push lever'} (plan and 3D).`);
}

// ================================================================================================ HANDHELD
/** handheld microphone: mesh ball head, grille bands, handle with switch */
function handMic(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, W = a.W, H = a.H, r = W / 2 * 0.98, hr = r * v.hd, hz = z0 + H - hr - (v.ant ? H * 0.0 : 0);
  const topz = v.ant ? z0 + H * 0.9 : z0 + H;
  const bz = topz - hr * 2;
  lathe(a, cx, cy, [[z0, r * 0.5], [z0 + 3, r * 0.58], [z0 + H * 0.25, r * 0.5], [z0 + H * 0.5, r * 0.46], [bz + 2, r * 0.62]], 20);
  a.ell(cx, cy, bz + hr, hr, hr, hr, 22, 14);
  for (const f of [0.35, 0.7]) a.add(mv(torus(hr * 1.0 * m.sqrt(1 - (f - 0.5) ** 2 * 4 * 0.9), 1.3, 24, 4), cx, cy, bz + hr * 2 * f));
  a.add(mv(torus(hr * 0.98, 2, 24, 4), cx, cy, bz + hr * 0.15)); a.add(mv(torus(r * 0.6, 1.8, 20, 4), cx, cy, bz + 3));
  a.cyl(cx, cy, z0 + H * 0.45, z0 + H * 0.5, r * 0.62, 16);
  a.box(cx - 3, a.YF + 0.5, z0 + H * 0.3, cx + 3, a.YF + 3, z0 + H * 0.38); a.ycyl(a.YF, a.YF + 1.5, cx, z0 + H * 0.25, 1.6, 8);
  if (v.ant) a.cyl(cx, a.YB - r * 0.45, z0 + H * 0.78, z0 + H, 1.8, 6);
  a.circ(cx, cy, hr); a.circ(cx, cy, r * 0.5, 'EQUIP-DETAIL');
  a.log(`Added a tapered handle with a base cap and switch, a collar and a ${v.hd > 0.9 ? 'large' : 'compact'} mesh ball head with two grille bands${v.ant ? ' and a short antenna' : ''} (plan and 3D).`);
}
/** mechanical stopwatch: round case, crown with bail, side buttons, face with ticks and hands */
function stopWatch(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, H = a.H, yF = a.YF, yB = a.YB, R = W / 2, zc = z0 + R;
  a.ycyl(yF + 1.5, yB, cx, zc, R, 36); a.add(mv(rotX(torus(R * 0.95, R * 0.07, 32, 6), m.PI / 2), cx, yF + 1.5, zc));
  a.ycyl(yF + 0.6, yF + 2.4, cx, zc, R * 0.86, 32);
  for (let k = 0; k < 60; k++) { const g = (k / 60) * TAU, big = k % 5 === 0; bladeY(a, cx, zc, g, R * (big ? 0.64 : 0.7), R * 0.78, big ? R * 0.022 : R * 0.01, big ? R * 0.022 : R * 0.01, yF + 0.2, yF + 1); }
  bladeY(a, cx, zc, 1.25, 0, R * 0.7, R * 0.025, R * 0.008, yF - 0.8, yF + 0.2);
  a.ycyl(yF - 0.8, yF + 1, cx, zc + R * 0.34, R * 0.2, 16); ringXZ(a, cx, yF - 0.8, zc + R * 0.34, R * 0.2, 0.5, 18); a.ycyl(yF - 0.8, yF + 1, cx, zc, R * 0.05, 10);
  a.cyl(cx, a.cy, z0 + 2 * R - 1, z0 + H - 4, R * 0.1, 10); a.cyl(cx, a.cy, z0 + H - 8, z0 + H - 2, R * 0.2, 14);   // stem and crown
  a.tube([[cx - R * 0.2, a.cy, zc + R * 0.9], [cx, a.cy, z0 + H - 0.5], [cx + R * 0.2, a.cy, zc + R * 0.9]], [1.2, 1.2, 1.2], 6);
  for (const s of [-1, 1]) a.tube([[cx + s * R * 0.78, a.cy, zc + R * 0.55], [cx + s * R * 0.9, a.cy, zc + R * 0.75]], [R * 0.09, R * 0.09], 8);
  a.rect(cx - R, yF, cx + R, yB); a.circ(cx, a.cy, R * 0.1, 'EQUIP-DETAIL');
  a.log('Added a round case with a bezel ring, a face with 60 minute ticks, a sub-dial and a second hand, a crown with bail ring and two side buttons (plan and 3D).');
}
/** handled magnifier on a display base */
function magnifier(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, H = a.H, yF = a.YF, yB = a.YB, R = W / 2 - 1, zc = z0 + H - R - 1, y0 = a.cy;
  a.cyl(cx, y0, z0, z0 + 4, m.min(a.D * 0.46, R * 0.7), 24); a.cone(cx, y0, z0 + 4, z0 + 9, m.min(a.D * 0.4, R * 0.55), 6, 20);
  a.tube([[cx, y0, z0 + 8], [cx, y0, zc - R * 0.6], [cx, y0, zc - R * 0.98]], [6.5, 8, 6], 12);                       // handle
  for (let k = 0; k < 4; k++) a.add(mv(torus(7.4, 0.9, 14, 4), cx, y0, z0 + 14 + k * 5));
  a.ycyl(y0 - 2.4, y0 + 2.4, cx, zc, R * 0.92, 36); a.add(mv(rotX(torus(R * 0.96, 2.8, 36, 6), m.PI / 2), cx, y0, zc));
  if (v.led) for (let k = 0; k < 8; k++) { const g = (k / 8) * TAU + 0.2; a.ycyl(y0 - 4.6, y0 - 2, cx + R * 0.99 * m.cos(g), zc + R * 0.99 * m.sin(g), 2.2, 8); }
  a.add(mv(rotX(torus(R * 0.55, 0.5, 28, 4), m.PI / 2), cx, y0 - 2.7, zc));
  a.circ(cx, y0, m.min(a.D * 0.46, R * 0.7)); a.rect(cx - R, y0 - 3, cx + R, y0 + 3, 'EQUIP-DETAIL');
  a.log(`Added a round lens in a ring frame${v.led ? ' with eight lamps' : ''}, a ribbed handle and a weighted display base (plan and 3D).`);
}
/** inline cordless screwdriver standing on its battery end */
function cordlessDriver(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.W / 2 * 0.96;
  a.cyl(cx, cy, z0, z0 + 3, r * 0.82, 20);
  lathe(a, cx, cy, [[z0 + 3, r * 0.84], [z0 + 8, r * 0.98], [z0 + H * 0.3, r], [z0 + H * 0.38, r * 0.86], [z0 + H * 0.5, r * 0.88], [z0 + H * 0.56, r * 0.86]], 22);
  for (let k = 0; k < 7; k++) a.add(mv(torus(r * 0.99, 1, 22, 4), cx, cy, z0 + 12 + k * (H * 0.2) / 6));
  a.cyl(cx, cy, z0 + H * 0.56, z0 + H * 0.62, r * 0.9, 22);
  lathe(a, cx, cy, [[z0 + H * 0.62, r * 0.88], [z0 + H * 0.74, r * 0.7], [z0 + H * 0.8, r * 0.52]], 20);
  a.cyl(cx, cy, z0 + H * 0.8, z0 + H * 0.88, r * 0.4, 16);                                                         // chuck
  a.cyl(cx, cy, z0 + H * 0.88, z0 + H, r * 0.12, 6);                                                              // hex bit
  a.box(cx - r * 0.5, a.YF, z0 + H * 0.42, cx + r * 0.5, a.YF + 4, z0 + H * 0.52);                                // rocker switch
  a.ycyl(a.YF, a.YF + 2, cx, z0 + H * 0.66, 2.4, 8);
  a.box(cx + r * 0.9, cy - 2, z0 + H * 0.34, cx + r * 1.0, cy + 2, z0 + H * 0.4);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.5, 'EQUIP-DETAIL');
  a.log('Added a battery end cap, a grip with rings, a rocker switch, a collar, a tapered nose with a chuck and a hex bit (plan and 3D).');
}
/** clamp meter: body, hinged jaw ring, display, dial, keys */
function clampMeter(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, Ro = W / 2 - 1, tr = m.max(2.5, m.min(8, (Ro - v.jaw * IN * 0.5) / 2)), zc = z0 + H - Ro - 1, y0 = a.cy;
  soft(a, cx, y0, W * 0.8, D * 0.96, 8, z0, zc - Ro * 0.5, 4, 3);
  a.box(cx - W * 0.26, yF, z0 + H * 0.5, cx + W * 0.26, yF + 3, zc - Ro * 0.9);
  arcXZ(a, cx, y0, zc, Ro - tr, 0.45, TAU - 0.55, tr, 26);
  a.box(cx - 12, yF + 2, zc - Ro - 4, cx + 12, yB - 2, zc - Ro * 0.5);
  a.box(cx + Ro * 0.5, y0 - D * 0.3, zc + Ro * 0.4, cx + Ro * 0.9, y0 + D * 0.3, zc + Ro * 0.62);                    // jaw tip
  a.box(cx - W * 0.4 - 1.5, y0 - D * 0.2, z0 + H * 0.33, cx - W * 0.4, y0 + D * 0.2, z0 + H * 0.52);                  // trigger lever
  a.ycyl(yF - 0.8, yF + 1, cx, z0 + H * 0.34, W * 0.2, 24); a.ycyl(yF - 2.4, yF - 0.8, cx, z0 + H * 0.34, W * 0.09, 14);   // dial
  for (let k = 0; k < 12; k++) { const g = (k / 12) * TAU; bladeY(a, cx, z0 + H * 0.34, g, W * 0.2, W * 0.24, 0.8, 0.8, yF - 1, yF); }
  for (let k = 0; k < 3; k++) a.box(cx - W * 0.28 + k * W * 0.2, yF - 2, z0 + H * 0.1, cx - W * 0.16 + k * W * 0.2, yF, z0 + H * 0.17);
  a.rect(cx - W * 0.4, yF, cx + W * 0.4, yB); a.circ(cx, y0, Ro, 'EQUIP-DETAIL');
  a.log(`Added the grip body with a display window, a rotary dial with tick marks, three keys, a trigger lever and an open jaw ring about ${v.jaw} in wide (plan and 3D).`);
}
/** handheld label maker: stepped keyboard, display, cassette bay, cutter */
function labelMaker(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB;
  soft(a, cx, a.cy, W, D, 14, z0, z0 + H * 0.5, 5, 3);
  soft(a, cx, yB - D * 0.4, W * 0.98, D * 0.8, 12, z0 + H * 0.5, z0 + H * 0.82, 4);                               // raised rear
  a.box(cx - W * 0.28, yB - D * 0.62, z0 + H * 0.82, cx + W * 0.28, yB - D * 0.18, z0 + H * 0.88);               // display bezel
  a.box(cx - W * 0.24, yB - D * 0.6, z0 + H * 0.88, cx + W * 0.24, yB - D * 0.2, z0 + H * 0.9);
  a.box(cx - W * 0.46, yB - D * 0.4, z0 + H * 0.82, cx - W * 0.3, yB - D * 0.1, z0 + H * 0.97);                  // cassette bay lid
  for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) {
    const x0 = cx - W * 0.42 + (c * W * 0.84) / v.cols, kw = (W * 0.84) / v.cols * 0.78, y0 = yF + D * 0.1 + r * (D * 0.55) / v.rows, kd = (D * 0.55) / v.rows * 0.78, zk = z0 + H * 0.5 + r * 2;
    a.box(x0, y0, zk, x0 + kw, y0 + kd, zk + 4);
  }
  a.box(cx + W * 0.34, yF + D * 0.06, z0 + H * 0.5, cx + W * 0.48, yF + D * 0.2, z0 + H * 0.58);                    // cutter lever
  a.box(cx - 4, yF + D * 0.06, z0 + H * 0.5, cx + 4, yF + D * 0.2, z0 + H * 0.54);
  a.box(cx + W * 0.46, yB - D * 0.55, z0 + H * 0.5, cx + W * 0.5, yB - D * 0.25, z0 + H * 0.7);                   // tape exit slot
  planRR(a, cx, a.cy, W, D, 14); a.rect(cx - W * 0.4, yF + D * 0.08, cx + W * 0.4, yF + D * 0.66, 'EQUIP-DETAIL'); a.rect(cx - W * 0.25, yB - D * 0.6, cx + W * 0.25, yB - D * 0.2, 'EQUIP-DETAIL');
  a.log(`Added the softened body with a raised rear, a display in a bezel, a cassette lid, a stepped ${v.cols} x ${v.rows} key grid and a cutter lever (plan and 3D).`);
}
/** handheld camp lantern: base, glass globe, cap, bail handle */
function lantern(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.W / 2 * 0.98;
  lathe(a, cx, cy, [[z0, r * 0.82], [z0 + H * 0.04, r * 0.94], [z0 + H * 0.16, r * 0.98], [z0 + H * 0.2, r * 0.9]], 24);
  a.add(mv(torus(r * 0.99, 1.4, 26, 4), cx, cy, z0 + H * 0.18));
  a.ell(cx, cy, z0 + H * 0.46, r * 0.88, r * 0.88, H * 0.28, 26, 12);                                              // globe
  a.cyl(cx, cy, z0 + H * 0.2, z0 + H * 0.64, r * 0.34, 14);                                                          // light column
  lathe(a, cx, cy, [[z0 + H * 0.68, r * 0.9], [z0 + H * 0.76, r * 0.98], [z0 + H * 0.82, r * 0.7], [z0 + H * 0.86, r * 0.3]], 24);
  a.add(mv(torus(r * 0.6, 0.7, 18, 4), cx, cy, z0 + H * 0.72));
  a.cyl(cx, cy, z0 + H * 0.86, z0 + H * 0.9, r * 0.14, 10);
  a.tube([[cx - r * 0.8, cy, z0 + H * 0.8], [cx - r * 0.7, cy, z0 + H * 0.97], [cx, cy, z0 + H], [cx + r * 0.7, cy, z0 + H * 0.97], [cx + r * 0.8, cy, z0 + H * 0.8]], [2.2, 2.2, 2.2, 2.2, 2.2], 8);
  a.ycyl(a.YF - 3, a.YF + 1, cx, z0 + H * 0.09, r * 0.2, 14); a.ycyl(a.YF - 1.4, a.YF + 1, cx + r * 0.55, z0 + H * 0.09, 2, 8);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.34, 'EQUIP-DETAIL');
  a.log('Added a flared base with a switch dial and lamp, a glass globe round a light column, a ventilated cap and a swing-over bail handle (plan and 3D).');
}

// ================================================================================================ PACKAGING
/** swing-top glass jar with a wire bail */
function swingJar(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.W / 2 * 0.98, nz = z0 + H * 0.8;
  lathe(a, cx, cy, [[z0, r * 0.82], [z0 + 3, r * 0.96], [z0 + H * 0.12, r], [z0 + H * 0.6, r], [z0 + H * 0.7, r * 0.82], [nz, r * 0.7], [nz + H * 0.04, r * 0.74]], 28);
  a.cyl(cx, cy, z0 + 0.5, z0 + 3.5, r * 0.7, 20);
  a.add(mv(torus(r * 0.72, 1.6, 26, 4), cx, cy, nz + H * 0.04));                                                    // rubber seal
  a.cyl(cx, cy, nz + H * 0.04, z0 + H * 0.93, r * 0.72, 26); a.cone(cx, cy, z0 + H * 0.93, z0 + H * 0.97, r * 0.72, r * 0.5, 22); a.cyl(cx, cy, z0 + H * 0.97, z0 + H, r * 0.46, 18);
  for (const s of [-1, 1]) {
    a.tube([[cx + s * r * 0.72, cy, nz + H * 0.02], [cx + s * r * 0.8, cy, z0 + H * 0.96], [cx + s * r * 0.5, cy, z0 + H * 0.995]], [1.3, 1.3, 1.3], 6);
    a.tube([[cx + s * r * 0.74, cy, nz + H * 0.02], [cx + s * r * 0.9, cy - r * 0.3, nz - H * 0.06]], [1.3, 1.3], 6);
  }
  a.tube([[cx - r * 0.5, cy, z0 + H * 0.995], [cx + r * 0.5, cy, z0 + H * 0.995]], [1.3, 1.3], 6);
  a.box(cx - r * 0.35, a.YF + 0.5, z0 + H * 0.3, cx + r * 0.35, a.YF + 1.5, z0 + H * 0.52);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.72, 'EQUIP-DETAIL');
  a.log('Added the glass body with a heavy base, a shoulder to a neck, a rubber seal ring, a ceramic style lid and a wire bail with clamp wires and a label panel (plan and 3D).');
}
/** tapered tub with a snap-on lid */
function tubLid(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, rt = a.W / 2 * 0.98, rb = rt * v.taper, lz = z0 + H * 0.9;
  a.cyl(cx, cy, z0, z0 + 2.4, rb * 0.92, 24);
  a.add(TUBE([[cx, cy, z0 + 2.4], [cx, cy, lz]], [rb, rt * 0.97], 28));
  for (const f of [0.28, 0.58]) a.add(mv(torus(rb + (rt * 0.97 - rb) * f, 0.9, 28, 4), cx, cy, z0 + 2.4 + (lz - z0 - 2.4) * f));
  a.add(mv(torus(rt * 0.99, 1.7, 28, 4), cx, cy, lz));
  a.cyl(cx, cy, lz, z0 + H * 0.96, rt, 28); a.cyl(cx, cy, z0 + H * 0.96, z0 + H, rt * 0.82, 26);
  a.box(cx - rt * 0.22, a.YF, lz, cx + rt * 0.22, a.YF + 5, z0 + H * 0.96);                                         // tamper tab
  a.cyl(cx, cy, z0 + H * 0.98, z0 + H, rt * 0.55, 18);
  a.circ(cx, cy, rt); a.circ(cx, cy, rt * 0.8, 'EQUIP-DETAIL');
  a.log('Added a tapered ribbed tub, a rolled rim, a snap-on lid with a stepped top and a front pull tab (plan and 3D).');
}
/** cardboard mailing tube with plastic end caps */
function mailTube(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.W / 2 * 0.98;
  a.cyl(cx, cy, z0 + 6, z0 + H - 6, r * 0.94, 30);
  for (const [za, zb] of [[z0, z0 + 14], [z0 + H - 14, z0 + H]]) { a.cyl(cx, cy, za, zb, r, 30); a.add(mv(torus(r * 0.99, 1.4, 28, 4), cx, cy, za === z0 ? z0 + 12 : z0 + H - 12)); }
  a.cyl(cx, cy, z0 + H - 1.5, z0 + H, r * 0.7, 22);
  a.box(cx - r * 0.6, a.YF + 0.5, z0 + H * 0.4, cx + r * 0.6, a.YF + 1.5, z0 + H * 0.6);
  a.tube(Array.from({ length: 13 }, (_, k) => { const g = k * 0.9; return [cx + r * 0.955 * m.cos(g + 0.4), cy + r * 0.955 * m.sin(g + 0.4), z0 + 14 + ((H - 28) * k) / 12]; }), Array(13).fill(0.8), 4);   // spiral seam
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.7, 'EQUIP-DETAIL');
  a.log('Added a cardboard tube with a spiral seam and a label panel, two plastic end caps with ridges and a recessed cap top (plan and 3D).');
}
/** square-shouldered perfume bottle with a sprayer */
function perfumeBottle(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, W = a.W, D = a.D, H = a.H, bh = H * 0.56;
  soft(a, cx, cy, W, D, W * 0.12, z0, z0 + bh, 3, 1.5);
  a.box(cx - W * 0.4, cy - D * 0.4, z0 + H * 0.06, cx + W * 0.4, cy + D * 0.4, z0 + bh - 2);                       // liquid
  a.box(cx - W * 0.46, a.YF, z0 + bh * 0.3, cx + W * 0.46, a.YF + 1.8, z0 + bh * 0.72);                     // label
  a.add(frustum([[cx - W * 0.5, cy - D * 0.5], [cx + W * 0.5, cy - D * 0.5], [cx + W * 0.5, cy + D * 0.5], [cx - W * 0.5, cy + D * 0.5]], z0 + bh, [[cx - W * 0.2, cy - D * 0.2], [cx + W * 0.2, cy - D * 0.2], [cx + W * 0.2, cy + D * 0.2], [cx - W * 0.2, cy + D * 0.2]], z0 + bh + H * 0.06));
  a.cyl(cx, cy, z0 + bh + H * 0.06, z0 + bh + H * 0.1, W * 0.22, 20); a.cyl(cx, cy, z0 + bh + H * 0.1, z0 + bh + H * 0.16, W * 0.18, 20);   // collar and sprayer ring
  a.cyl(cx, cy, z0 + bh + H * 0.16, z0 + H * 0.98, W * 0.14, 16);
  lathe(a, cx, cy, [[z0 + bh + H * 0.1, W * 0.26], [z0 + H * 0.78, W * 0.32], [z0 + H * 0.97, W * 0.32], [z0 + H, W * 0.26]], 22);   // cap
  a.circ(cx, cy, W * 0.5); planRR(a, cx, cy, W, D, W * 0.12); a.circ(cx, cy, W * 0.3, 'EQUIP-DETAIL');
  a.log('Added a heavy glass base with the liquid inside, a label panel, square shoulders, a metal collar with sprayer ring and a round cap (plan and 3D).');
}
/** pizza box with its lid standing open at the back, pizza on the tray */
function pizzaBox(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, th = H * 0.12, R = m.min(W, D) * 0.44, zt = z0 + th, lid = 4;
  a.box(cx - W / 2, yF, z0, cx + W / 2, yB - lid, z0 + 1.5);
  a.box(cx - W / 2, yF, z0, cx + W / 2, yF + 1.8, zt); a.box(cx - W / 2, yB - lid - 1.8, z0, cx + W / 2, yB - lid, zt);
  a.box(cx - W / 2, yF, z0, cx - W / 2 + 1.8, yB - lid, zt); a.box(cx + W / 2 - 1.8, yF, z0, cx + W / 2, yB - lid, zt);
  a.box(cx - W * 0.26, yF + 1.8, zt - 3, cx + W * 0.26, yF + 6, zt);                                               // front tuck flap
  const cyc = (yF + yB - lid) / 2;
  a.cyl(cx, cyc, z0 + 1.5, z0 + 5, R, 36); a.add(mv(torus(R * 0.96, 3, 34, 5), cx, cyc, z0 + 7.5));
  a.cyl(cx, cyc, z0 + 5, z0 + 8, R * 0.92, 34);
  for (let k = 0; k < 7; k++) { const g = (k / 7) * TAU + 0.3; a.cyl(cx + R * 0.55 * m.cos(g), cyc + R * 0.55 * m.sin(g), z0 + 8, z0 + 9.5, R * 0.1, 12); }
  for (let k = 0; k < 3; k++) { const g = (k / 3) * TAU + 1; a.cyl(cx + R * 0.2 * m.cos(g), cyc + R * 0.2 * m.sin(g), z0 + 8, z0 + 9.5, R * 0.1, 12); }
  a.box(cx - W / 2, yB - lid, z0, cx + W / 2, yB, z0 + H);                                                          // open lid, standing
  a.box(cx - W / 2, yB - lid - 1, z0 + H - 3, cx + W / 2, yB - lid, z0 + H);
  a.box(cx - W * 0.3, yB - lid - 0.8, z0 + th + 6, cx + W * 0.3, yB - lid, z0 + th + H * 0.2);                     // printed panel
  for (let k = 0; k < 4; k++) a.cyl(cx - W * 0.15 + k * W * 0.1, yB - lid - 0.8, z0 + H * 0.7, z0 + H * 0.74, 3, 8);
  a.rect(cx - W / 2, yF, cx + W / 2, yB - lid); a.rect(cx - W / 2, yB - lid, cx + W / 2, yB, 'EQUIP-DETAIL'); a.circ(cx, cyc, R, 'EQUIP-DETAIL');
  a.log('Added the tray with side walls and a tuck flap, a pizza with a raised crust and toppings, and the lid standing open at the back with a printed panel and vent holes (plan and 3D).');
}
/** paper shopping bag with rope handles */
function paperBag(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, bh = H * 0.8, t = 1.4;
  a.box(cx - W / 2, yF, z0, cx + W / 2, yB, z0 + 2);
  a.box(cx - W / 2, yF, z0, cx + W / 2, yF + t, z0 + bh); a.box(cx - W / 2, yB - t, z0, cx + W / 2, yB, z0 + bh);
  for (const s of [-1, 1]) {
    const xs = s > 0 ? cx + W / 2 - t : cx - W / 2;
    a.box(xs, yF, z0, xs + t, yB, z0 + bh);
    a.box(s > 0 ? cx + W / 2 - D * 0.3 : cx - W / 2, a.cy - 0.5, z0 + 2, s > 0 ? cx + W / 2 : cx - W / 2 + D * 0.3, a.cy + 0.5, z0 + bh);   // side gusset fold line
  }
  a.box(cx - W / 2, yF - 0.0, z0 + bh - 14, cx + W / 2, yF + t + 1, z0 + bh);                                       // folded hem
  a.box(cx - W / 2, yB - t - 1, z0 + bh - 14, cx + W / 2, yB, z0 + bh);
  a.box(cx - W * 0.28, yF, z0 + bh * 0.3, cx + W * 0.28, yF + 1.5, z0 + bh * 0.62);                         // print patch
  for (const y of [yF + D * 0.3, yB - D * 0.3]) { a.tube([[cx - W * 0.22, y, z0 + bh - 6], [cx - W * 0.2, y, z0 + H * 0.95], [cx, y, z0 + H], [cx + W * 0.2, y, z0 + H * 0.95], [cx + W * 0.22, y, z0 + bh - 6]], [1.6, 1.6, 1.6, 1.6, 1.6], 6); a.cyl(cx - W * 0.22, y, z0 + bh - 8, z0 + bh - 2, 3, 8); a.cyl(cx + W * 0.22, y, z0 + bh - 8, z0 + bh - 2, 3, 8); }
  a.rect(cx - W / 2, yF, cx + W / 2, yB); a.rect(cx - W / 2 + t, yF + t, cx + W / 2 - t, yB - t, 'EQUIP-DETAIL');
  a.log('Added the paper panels with side gusset folds and a folded hem, a print patch, a flat base and two rope handles knotted into reinforcing eyelets (plan and 3D).');
}
/** trigger spray bottle */
function sprayBottle(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, bw = W * 0.96, bd = D * 0.5, by = yB - bd / 2, bh = H * 0.66;
  soft(a, cx, by, bw, bd, bd * 0.35, z0, z0 + bh, 4, 2);
  a.add(frustum(rrPoly(cx, by, bw, bd, bd * 0.35), z0 + bh, rrPoly(cx, by, W * 0.34, W * 0.34, W * 0.17), z0 + bh + H * 0.1));
  a.cyl(cx, by, z0 + bh + H * 0.1, z0 + bh + H * 0.15, W * 0.2, 20);
  for (let k = 0; k < 14; k++) { const g = (k / 14) * TAU; a.cyl(cx + W * 0.2 * m.cos(g), by + W * 0.2 * m.sin(g), z0 + bh + H * 0.1, z0 + bh + H * 0.15, 0.9, 4); }
  const zh = z0 + bh + H * 0.15;
  soft(a, cx, by - bd * 0.1, W * 0.34, bd * 0.9, 8, zh, z0 + H * 0.94, 3);
  a.box(cx - W * 0.1, yF + 2, zh + H * 0.06, cx + W * 0.1, by - bd * 0.2, z0 + H * 0.88);                             // head barrel
  a.ycyl(yF, yF + 6, cx, zh + H * 0.14, W * 0.07, 10);                                                              // nozzle
  a.tube([[cx, by - bd * 0.25, z0 + H * 0.9], [cx, yF + D * 0.35, z0 + H * 0.8], [cx, yF + D * 0.3, z0 + H * 0.64]], [W * 0.05, W * 0.05, W * 0.03], 8);   // trigger
  a.box(cx - W * 0.06, yF + D * 0.32, z0 + H * 0.58, cx + W * 0.06, yF + D * 0.42, z0 + H * 0.74);
  a.box(cx - bw * 0.42, yF + D * 0.52, z0 + bh * 0.28, cx + bw * 0.42, yF + D * 0.52 + 0.6, z0 + bh * 0.76);
  planRR(a, cx, by, bw, bd, bd * 0.35); a.rect(cx - W * 0.1, yF, cx + W * 0.1, by, 'EQUIP-DETAIL');
  a.log('Added a softened bottle with a tapering shoulder and ringed neck, a sprayer head with barrel, nozzle and a curved trigger, and a label panel (plan and 3D).');
}
/** long-neck glass beer bottle with crown cap */
function beerBottle(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.W / 2 * 0.98;
  lathe(a, cx, cy, [[z0, r * 0.84], [z0 + 3, r * 0.98], [z0 + H * 0.48, r], [z0 + H * 0.58, r * 0.84], [z0 + H * 0.66, r * 0.5], [z0 + H * 0.72, r * 0.36], [z0 + H * 0.9, r * 0.32], [z0 + H * 0.93, r * 0.4], [z0 + H * 0.95, r * 0.36]], 28);
  a.cyl(cx, cy, z0 + 0.5, z0 + 3.5, r * 0.78, 20);
  a.cyl(cx, cy, z0 + H * 0.12, z0 + H * 0.42, r * 1.0, 28);                                                          // label wrap
  a.cone(cx, cy, z0 + H * 0.6, z0 + H * 0.72, r * 0.82, r * 0.38, 20);                                               // neck label
  a.cyl(cx, cy, z0 + H * 0.95, z0 + H * 0.985, r * 0.5, 24); a.add(mv(torus(r * 0.5, 1.2, 24, 4), cx, cy, z0 + H * 0.95));
  for (let k = 0; k < 21; k++) { const g = (k / 21) * TAU; a.cyl(cx + r * 0.52 * m.cos(g), cy + r * 0.52 * m.sin(g), z0 + H * 0.94, z0 + H * 0.965, 0.9, 4); }
  a.cyl(cx, cy, z0 + H * 0.985, z0 + H, r * 0.4, 18);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.5, 'EQUIP-DETAIL');
  a.log('Added a glass bottle with a punt base, a wrapped body label, a long tapering neck with a neck label and a crown cap with twenty-one crimps (plan and 3D).');
}

// ================================================================================================ ENCLOSURES
/** extruded aluminium case with end plates, top fins, ports on the plates */
function extrudedCase(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, ep = 3.5, zc = z0 + H / 2;
  prismY(a, rrPoly(cx, zc, W * 0.94, H * 0.94, 5), yF + ep, yB - ep);
  for (let k = 0; k < v.fins; k++) { const x = cx - W * 0.36 + (W * 0.72 * k) / (v.fins - 1 || 1); a.box(x - 1, yF + ep, z0 + H * 0.94, x + 1, yB - ep, z0 + H); }
  for (const s of [-1, 1]) for (const f of [0.3, 0.7]) a.box(s > 0 ? cx + W * 0.47 : cx - W * 0.47 - 1, yF + ep, z0 + H * f - 0.7, s > 0 ? cx + W * 0.47 + 1 : cx - W * 0.47, yB - ep, z0 + H * f + 0.7);   // side grooves
  for (const [y0, y1] of [[yF, yF + ep], [yB - ep, yB]]) { a.box(cx - W / 2, y0, z0, cx + W / 2, y1, z0 + H); for (const sx of [-1, 1]) for (const sz of [0.12, 0.88]) screwY(a, cx + sx * W * 0.44, z0 + H * sz, y0 === yF ? yF : yB + 1.6, 2.1, 1.4, y0 === yF ? -1 : 1); }
  for (let k = 0; k < v.leds; k++) a.ycyl(yF - 2, yF, cx - W * 0.36 + k * 9, z0 + H * 0.72, 2, 8);
  a.ycyl(yF - 3, yF, cx + W * 0.28, z0 + H * 0.4, 6, 14); a.box(cx - W * 0.4, yF - 2, z0 + H * 0.26, cx - W * 0.1, yF, z0 + H * 0.5);
  a.rect(cx - W / 2, yF, cx + W / 2, yB); a.rect(cx - W * 0.47, yF + ep, cx + W * 0.47, yB - ep, 'EQUIP-DETAIL');
  a.log(`Added a rounded extruded body with ${v.fins} top fins and side grooves, two end plates with corner screws, LEDs, a port block and a rotary control (plan and 3D).`);
}
/** weatherproof outdoor socket box with a sloped flip cover */
function socketBox(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB;
  a.box(cx - W / 2, yB - D * 0.5, z0, cx + W / 2, yB, z0 + H * 0.86);
  prismX(a, [[yB - D * 0.5, z0 + H * 0.8], [yF + 1, z0 + H * 0.62], [yF + 1, z0 + H * 0.12], [yB - D * 0.5, z0 + H * 0.12]], cx - W * 0.46, cx + W * 0.46);
  prismX(a, [[yB, z0 + H], [yF, z0 + H * 0.88], [yF, z0 + H * 0.66], [yB - D * 0.5, z0 + H * 0.74], [yB, z0 + H * 0.8]], cx - W * 0.5, cx + W * 0.5);   // flip cover
  for (let k = 0; k < v.gang; k++) { const x = cx + (k - (v.gang - 1) / 2) * (W * 0.82 / v.gang); a.ycyl(yF - 1.5, yF + 1, x, z0 + H * 0.36, W * 0.8 / v.gang * 0.38, 20); a.box(x - 3, yF - 2, z0 + H * 0.4, x + 3, yF, z0 + H * 0.46); for (const dx of [-5.5, 5.5]) a.box(x + dx - 1.2, yF - 2, z0 + H * 0.28, x + dx + 1.2, yF, z0 + H * 0.34); }
  for (const s of [-1, 1]) a.cyl(cx + s * W * 0.4, yB - D * 0.25, z0 + H * 0.78, z0 + H * 0.9, 2.4, 8);
  for (const s of [-1, 1]) a.box(cx + s * W * 0.3 - 3, yB - 3, z0 + H * 0.96, cx + s * W * 0.3 + 3, yB, z0 + H);
  a.box(cx - 8, yF - 1, z0 + H * 0.64, cx + 8, yF + 2, z0 + H * 0.7);                                                // cover latch tab
  a.cyl(cx, yB - D * 0.28, z0, z0 + H * 0.12, 6, 10);                                                                // cable entry
  a.rect(cx - W / 2, yB - D * 0.5, cx + W / 2, yB); a.rect(cx - W * 0.46, yF + 1, cx + W * 0.46, yB - D * 0.5, 'EQUIP-DETAIL');
  a.log(`Added a back box with a flanged sloped flip cover, a latch tab, ${v.gang} socket face${v.gang > 1 ? 's' : ''} with earth strips and pin slots and a cable entry (plan and 3D).`);
}
/** ventilated power-supply case: U cover with slots, terminal front, rear fan grille */
function psuCase(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB;
  a.box(cx - W / 2, yF, z0 + 3, cx + W / 2, yB, z0 + 5);
  for (const s of [-1, 1]) for (const y of [yF + 10, yB - 10]) a.cyl(cx + s * (W * 0.44), y, z0, z0 + 3, 4, 8);
  a.box(cx - W / 2, yF, z0 + 5, cx - W / 2 + 1.6, yB, z0 + H); a.box(cx + W / 2 - 1.6, yF, z0 + 5, cx + W / 2, yB, z0 + H);
  a.box(cx - W / 2, yF, z0 + H - 3, cx + W / 2, yB, z0 + H - 1.6);
  a.box(cx - W / 2, yF, z0 + 5, cx + W / 2, yF + 2, z0 + H);
  a.box(cx - W / 2, yB - 2, z0 + 5, cx + W / 2, yB, z0 + H);
  for (let r = 0; r < v.rows; r++) for (let k = 0; k < v.slots; k++) a.box(cx - W * 0.4 + (W * 0.8 * (k + 0.5)) / v.slots - 1.2, yF + D * 0.14 + r * (D * 0.7) / v.rows, z0 + H - 1.6, cx - W * 0.4 + (W * 0.8 * (k + 0.5)) / v.slots + 1.2, yF + D * 0.14 + r * (D * 0.7) / v.rows + (D * 0.5) / v.rows, z0 + H);
  for (let k = 0; k < v.terms; k++) { const x = cx - W * 0.4 + ((W * 0.8) * (k + 0.5)) / v.terms; a.box(x - W * 0.8 / v.terms * 0.35, yF - 4, z0 + H * 0.28, x + W * 0.8 / v.terms * 0.35, yF, z0 + H * 0.72); a.ycyl(yF - 5, yF - 4, x, z0 + H * 0.5, W * 0.8 / v.terms * 0.2, 8); }
  if (v.fan) { const fr = m.min(H * 0.38, W * 0.2); ringXZ(a, cx + W * 0.2, yB + 0.5, z0 + H * 0.52, fr, 0.9, 20); ringXZ(a, cx + W * 0.2, yB + 0.5, z0 + H * 0.52, fr * 0.6, 0.7, 16); ringXZ(a, cx + W * 0.2, yB + 0.5, z0 + H * 0.52, fr * 0.25, 0.7, 12); a.ycyl(yB - 0.2, yB + 1.6, cx + W * 0.2, z0 + H * 0.52, fr * 0.1, 8); }
  a.ycyl(yF - 4, yF, cx - W * 0.4, z0 + H * 0.86, 2, 8);
  a.rect(cx - W / 2, yF, cx + W / 2, yB); for (let k = 0; k < v.slots; k++) a.line(cx - W * 0.4 + (W * 0.8 * (k + 0.5)) / v.slots, yF + D * 0.14, cx - W * 0.4 + (W * 0.8 * (k + 0.5)) / v.slots, yB - D * 0.14, 'EQUIP-DETAIL');
  a.log(`Added a U cover with ${v.rows} rows of ${v.slots} top vent slots, side walls, a front plate with ${v.terms} terminal blocks, four feet${v.fan ? ' and a rear fan grille with rings' : ''} (plan and 3D).`);
}
/** pole-mounted sun-shield enclosure with U-bolt clamps */
function poleBox(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, pr = v.pole * IN / 2, py = yB - pr - 1, bd = D - pr * 2 - 3;
  a.cyl(cx, py, z0, z0 + H, pr, 18);
  a.box(cx - W * 0.46, yF + 2, z0 + H * 0.1, cx + W * 0.46, yF + 2 + bd, z0 + H * 0.78);
  a.box(cx - W * 0.46, yF + 0.4, z0 + H * 0.12, cx + W * 0.46, yF + 2, z0 + H * 0.76);                                  // door
  for (const sx of [-1, 1]) for (const sz of [0.2, 0.7]) screwY(a, cx + sx * W * 0.4, z0 + H * sz, yF + 0.4, 2.6, 1.6);
  a.box(cx - 6, yF - 2.4, z0 + H * 0.42, cx + 6, yF + 0.4, z0 + H * 0.5);
  prismX(a, [[yF - 2, z0 + H * 0.86], [yB - 2, z0 + H], [yB - 2, z0 + H * 0.94], [yF - 2, z0 + H * 0.8]], cx - W / 2, cx + W / 2);   // sun shield
  for (const z of [z0 + H * 0.2, z0 + H * 0.64]) { a.box(cx - W * 0.18, yF + 2 + bd, z - 4, cx + W * 0.18, py - pr - 1, z + 4); a.add(mv(torus(pr + 1.2, 1.8, 20, 4), cx, py, z)); for (const s of [-1, 1]) a.cyl(cx + s * (pr + 3), py - 3, z - 8, z + 8, 1.4, 6); }
  a.cyl(cx + W * 0.3, yF + 2 + bd * 0.5, z0 + H * 0.05, z0 + H * 0.1, 3, 8);
  a.rect(cx - W * 0.46, yF + 2, cx + W * 0.46, yF + 2 + bd); a.circ(cx, py, pr, 'EQUIP-DETAIL');
  a.log(`Added a gasketed box with a door, a latch pad and four screws, a sloping sun shield on top, two clamp brackets with ring bands and U-bolts round a ${v.pole} in pole (plan and 3D).`);
}
/** ceiling round sensor / smoke detector housing */
function roundDetector(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, r = a.W / 2 * 0.99;
  a.cyl(cx, cy, z0, z0 + H * 0.2, r, 36);
  for (let k = 0; k < 3; k++) { const g = (k / 3) * TAU + 0.5; a.cyl(cx + r * 0.88 * m.cos(g), cy + r * 0.88 * m.sin(g), z0 + H * 0.2, z0 + H * 0.26, r * 0.07, 8); }
  lathe(a, cx, cy, [[z0 + H * 0.2, r * 0.94], [z0 + H * 0.52, r * 0.9], [z0 + H * 0.82, r * 0.7], [z0 + H * 0.96, r * 0.42], [z0 + H, r * 0.34]], 32);
  for (const [f, ra] of [[0.4, 0.92], [0.58, 0.84], [0.74, 0.72]]) a.add(mv(torus(r * ra, 1.5, 32, 4), cx, cy, z0 + H * f));
  for (let k = 0; k < v.vents; k++) { const g = (k / v.vents) * TAU; a.cyl(cx + r * 0.6 * m.cos(g), cy + r * 0.6 * m.sin(g), z0 + H * 0.78, z0 + H * 0.9, 1.4, 5); }
  a.cone(cx, cy, z0 + H * 0.9, z0 + H, r * 0.34, r * 0.2, 24);
  a.cyl(cx + r * 0.52, cy - r * 0.52, z0 + H * 0.84, z0 + H * 0.9, 1.9, 8);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.9, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.34, 'EQUIP-DETAIL');
  a.log(`Added a ceiling base with screw bosses, a stepped dome with three louvre rings, ${v.vents} vent studs, a raised test button and a status lamp (plan and 3D).`);
}
/** outdoor louvred cabinet on a plinth, double doors, padlock hasp, sloped roof */
function louvreCabinet(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, pl = H * 0.08, zr = z0 + H * 0.93;
  a.box(cx - W / 2, yF, z0, cx + W / 2, yB, z0 + pl);
  a.box(cx - W * 0.47, yF + 2, z0 + pl, cx + W * 0.47, yB - 1, zr);
  prismX(a, [[yF - 1, zr - 2], [yB, z0 + H], [yB, zr - 2]], cx - W / 2, cx + W / 2);
  a.box(cx - W / 2, yF - 1, zr - 5, cx + W / 2, yB, zr - 1);
  const dw = (W * 0.9) / 2;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? cx - W * 0.45 : cx + 0.5, x1 = x0 + dw - 0.5;
    a.box(x0, yF, z0 + pl + 4, x1, yF + 2.2, zr - 8);
    for (let k = 0; k < v.louv; k++) { const z = z0 + pl + H * 0.14 + k * ((zr - 14 - (z0 + pl + H * 0.14) - H * 0.12) / v.louv); a.box(x0 + dw * 0.14, yF - 2.4, z, x1 - dw * 0.14, yF, z + m.max(3.2, H * 0.012)); }
    a.box(x0 + dw * 0.14, yF - 1.5, zr - H * 0.34, x1 - dw * 0.14, yF + 0.2, zr - H * 0.34 + 1);
    for (const z of [z0 + pl + H * 0.14, zr - H * 0.14]) a.cyl(s < 0 ? cx - W * 0.46 : cx + W * 0.46, yF + 1, z - 6, z + 6, 2.2, 8);
  }
  a.box(cx - 2.2, yF - 3, z0 + H * 0.4, cx + 2.2, yF, z0 + H * 0.6); a.box(cx + 2, yF - 5, z0 + H * 0.48, cx + 14, yF - 3, z0 + H * 0.52);
  a.box(cx - 9, yF - 3, z0 + H * 0.34, cx + 9, yF - 1, z0 + H * 0.4); a.cyl(cx, yF - 4, z0 + H * 0.28, z0 + H * 0.34, 5, 10);        // padlock hasp
  a.rect(cx - W / 2, yF, cx + W / 2, yB); a.line(cx, yF, cx, yB, 'EQUIP-DETAIL'); a.rect(cx - W * 0.45, yF, cx + W * 0.45, yF + 2.2, 'EQUIP-DETAIL');
  a.log(`Added a plinth, a body with a sloping roof and drip lip, two hinged doors with ${v.louv} louvre slats each, hinge barrels and a hasp with a padlock (plan and 3D).`);
}
/** stainless hygienic enclosure with a sloped top and clamp latches */
function hygieneBox(a, v) {
  const cx = a.cx, z0 = a.Z0, W = a.W, D = a.D, H = a.H, yF = a.YF, yB = a.YB, ft = 12;
  for (const sx of [-1, 1]) for (const y of [yF + D * 0.16, yB - D * 0.16]) a.cone(cx + sx * W * 0.4, y, z0, z0 + ft, 8, 5, 10);
  prismX(a, [[yF, z0 + ft], [yB, z0 + ft], [yB, z0 + H], [yF, z0 + H - H * 0.14]], cx - W * 0.48, cx + W * 0.48);
  prismX(a, [[yF - 2, z0 + ft + 6], [yF, z0 + ft + 6], [yF, z0 + H - H * 0.14 - 6], [yF - 2, z0 + H - H * 0.14 - 7]], cx - W * 0.44, cx + W * 0.44);   // door panel
  a.box(cx - W * 0.46, yF - 2.8, z0 + ft + 4, cx + W * 0.46, yF - 2, z0 + ft + 8);
  for (let k = 0; k < v.clamps; k++) { const x = cx + (k - (v.clamps - 1) / 2) * (W * 0.7 / (v.clamps - 1 || 1)); a.box(x - 4, yF - 6, z0 + H * 0.5, x + 4, yF - 2, z0 + H * 0.58); a.cyl(x, yF - 6, z0 + H * 0.5 - 3, z0 + H * 0.58 + 3, 2.2, 8); }
  for (const s of [-1, 1]) a.cyl(cx + s * W * 0.46, yF - 1, z0 + H * 0.12 + ft, z0 + H * 0.4, 2.8, 8);
  a.cyl(cx + W * 0.3, yF + D * 0.5, z0 + ft - 6 + 6, z0 + ft + 1, 5, 10);
  for (let k = 0; k < 2; k++) a.cyl(cx - W * 0.2 + k * 20, yF + D * 0.5, z0 + ft - 1, z0 + ft, 7, 12);
  a.rect(cx - W * 0.48, yF, cx + W * 0.48, yB); a.rect(cx - W * 0.44, yF - 2, cx + W * 0.44, yF, 'EQUIP-DETAIL');
  a.log(`Added four conical feet, a stainless shell with a sloped top, a gasketed door with ${v.clamps} swing clamps, hinge barrels and two cable glands underneath (plan and 3D).`);
}

// ================================================================================================ families
/** every builder runs with its body face set 2.5 mm back, and thin details drawn flush on the face stand proud of it */
const relief = (fn, k = 2.5) => (a, v) => {
  a.YF += k; a.D -= k; a.cy = (a.YF + a.YB) / 2;
  const F = a.YF, ob = a.box.bind(a), oy = a.ycyl.bind(a);
  const P = pd(a);
  a.box = (x0, y0, z0, x1, y1, z1) => (y0 === F && y1 > F && y1 - F <= 2.5 ? ob(x0, F - m.max(y1 - F, P), z0, x1, F, z1) : ob(x0, y0, z0, x1, y1, z1));
  a.ycyl = (y0, y1, x, z, r, sg) => (y0 === F && y1 > F && y1 - F <= 2.5 ? oy(F - m.max(y1 - F, P), F, x, z, r, sg) : oy(y0, y1, x, z, r, sg));
  return fn(a, v);
};
const FAMS = [
  // ---- products (34)
  fam({ cat: 'industrial/products', title: 'Generic oval slow cooker', desc: (v) => `Slow cooker, ${v.qt} quart, ${v.round ? 'round' : 'oval'}: a footed base with a pot rim, side handles, a glass dome lid with knob, a dial and a lamp.`,
    vs: [VI('1.5 quart, round', 9.5, 9.5, 8.5, { qt: 1.5, round: true }), VI('3 quart, round', 11.5, 11.5, 10, { qt: 3, round: true }), VI('4 quart, oval', 15, 10.5, 10, { qt: 4, round: false }), VI('6 quart, oval', 17, 11.5, 11, { qt: 6, round: false }), VI('7 quart, oval', 18.5, 12.5, 12, { qt: 7, round: false }), VI('8 quart, large oval', 20, 13, 12.5, { qt: 8, round: false })], build: slowCooker }),
  fam({ cat: 'industrial/products', title: 'Generic upright hand mixer', desc: (v) => `Hand mixer with ${v.speeds} speeds standing on its heel: a softened motor body, a grip arch, two wire beaters, a speed slider and an eject button${v.turbo ? ' with a turbo button' : ''}.`,
    vs: [VI('3 speed, compact', 6.2, 3, 7, { speeds: 3, turbo: false }), VI('5 speed', 7, 3.4, 8, { speeds: 5, turbo: false }), VI('7 speed, turbo', 7.4, 3.6, 8.6, { speeds: 7, turbo: true }), VI('9 speed, turbo', 7.8, 3.8, 9, { speeds: 9, turbo: true }), VI('9 speed, long beaters', 8, 3.8, 10, { speeds: 9, turbo: true })], build: handMixer }),
  fam({ cat: 'industrial/products', title: 'Generic deep-case wall clock', desc: (v) => `Wall clock, ${v.sq ? 'square' : 'round'}: a deep case with a bezel, twelve hour marks, hour, minute and second hands and a hanging bracket.`,
    vs: [VI('round, 8 in', 8, 2, 8, { sq: false }), VI('round, 10 in', 10, 2.2, 10, { sq: false }), VI('round, 12 in', 12, 2.4, 12, { sq: false }), VI('round, 14 in', 14, 2.6, 14, { sq: false }), VI('round, 18 in', 18, 3, 18, { sq: false }), VI('square, 10 in', 10, 2.2, 10, { sq: true }), VI('square, 14 in', 14, 2.6, 14, { sq: true })], build: wallClock }),
  fam({ cat: 'industrial/products', title: 'Generic manual pepper mill', desc: (v) => `Pepper mill with a turned body, base cap, grip rings and a collar, and ${v.crank ? 'a crank arm and knob' : 'a domed wing-bar knob'} on top.`,
    vs: [VI('5 in, knob', 1.9, 1.9, 5, { crank: false }), VI('6 in, knob', 2, 2, 6, { crank: false }), VI('8 in, knob', 2.2, 2.2, 8, { crank: false }), VI('10 in, knob', 2.4, 2.4, 10, { crank: false }), VI('8 in, crank', 3.4, 2.2, 8, { crank: true }), VI('12 in, crank', 4, 2.6, 12, { crank: true })], build: pepperMill }),
  fam({ cat: 'industrial/products', title: 'Generic slatted drum table lamp', desc: (v) => `Table lamp with a ceramic round base, a stem with socket and bulb and a ${v.taper < 1 ? 'tapered' : 'straight'} drum shade made of rings and slats.`,
    vs: [['straight, 16 in', 8, 8, 16, 0, { taper: 1 }], ['straight, 20 in', 10, 10, 20, 0, { taper: 1 }], ['tapered, 22 in', 12, 12, 22, 0, { taper: 0.72 }], ['tapered, 26 in', 14, 14, 26, 0, { taper: 0.72 }], ['straight, 30 in', 14, 14, 30, 0, { taper: 1 }], ['tapered, 32 in', 16, 16, 32, 0, { taper: 0.66 }]], build: slatLamp }),
  fam({ cat: 'industrial/products', title: 'Generic wall soap dispenser', desc: (v) => `Wall soap dispenser: a back plate, a softened tank with level window and fill cap, a nozzle with drip tray and ${v.sensor ? 'a round sensor eye' : 'a push lever'}.`,
    vs: [VI('manual, 0.5 litre', 4.2, 3.6, 7.2, { sensor: false }), VI('manual, 1 litre', 4.8, 4, 9, { sensor: false }), VI('sensor, 0.8 litre', 4.6, 4, 8.4, { sensor: true }), VI('sensor, 1.2 litre', 5, 4.4, 10, { sensor: true })], build: soapDispenser }),
  // ---- handheld (34)
  fam({ cat: 'industrial/handheld', title: 'Generic handheld microphone', desc: (v) => `Handheld microphone: a tapered handle with a base cap and switch, a collar and a mesh ball head with grille bands${v.ant ? ' and a short antenna' : ''}.`,
    vs: [VI('compact, 6 in', 1.7, 1.7, 6, { hd: 0.9, ant: false }), VI('wired, 7.5 in', 2, 2, 7.5, { hd: 0.95, ant: false }), VI('wired, large head, 8 in', 2.3, 2.3, 8, { hd: 1, ant: false }), VI('wireless, 9 in', 2, 2, 9, { hd: 0.95, ant: true }), VI('wireless, 10 in', 2.2, 2.2, 10, { hd: 0.95, ant: true })], build: handMic }),
  fam({ cat: 'industrial/handheld', title: 'Generic mechanical stopwatch', desc: () => 'Stopwatch: a round case with a bezel ring, a face with sixty ticks, a sub-dial and second hand, a crown with bail ring and two side buttons.',
    vs: [[1.8, 0.7, 2.6], [2.2, 0.8, 3.1], [2.6, 0.9, 3.6], [3, 1, 4.1], [3.6, 1.2, 4.9]].map(([w, d, h]) => VI(`${w} in face`, w, d, h, {})), build: stopWatch }),
  fam({ cat: 'industrial/handheld', title: 'Generic handled magnifier with display base', desc: (v) => `Magnifier with a round lens in a ring frame${v.led ? ' with eight lamps' : ''}, a ribbed handle and a weighted display base.`,
    vs: [VI('2.5 in lens', 2.7, 1.7, 5.4, { led: false }), VI('3 in lens', 3.2, 1.8, 6.4, { led: false }), VI('4 in lens', 4.2, 2.2, 8.2, { led: false }), VI('4 in lens, lamps', 4.2, 2.4, 8.4, { led: true }), VI('5 in lens, lamps', 5.2, 2.6, 10, { led: true })], build: magnifier }),
  fam({ cat: 'industrial/handheld', title: 'Generic inline cordless screwdriver', desc: () => 'Inline screwdriver standing on its battery end: a grip with rings, a rocker switch, a collar, a tapered nose with chuck and a hex bit.',
    vs: [VI('compact, 6.5 in', 1.5, 1.5, 6.5, {}), VI('standard, 8 in', 1.7, 1.7, 8, {}), VI('long, 9.5 in', 1.8, 1.8, 9.5, {}), VI('heavy duty, 10 in', 2, 2, 10, {}), VI('extra long, 11.5 in', 2, 2, 11.5, {})], build: cordlessDriver }),
  fam({ cat: 'industrial/handheld', title: 'Generic clamp meter', desc: (v) => `Clamp meter: a grip body with a display window, a rotary dial with ticks, three keys, a trigger and an open jaw ring about ${v.jaw} in wide.`,
    vs: [VI('0.7 in jaw', 2.4, 1.1, 7, { jaw: 0.7 }), VI('1 in jaw', 2.8, 1.2, 7.8, { jaw: 1 }), VI('1.4 in jaw', 3.2, 1.3, 8.6, { jaw: 1.4 }), VI('1.8 in jaw', 3.6, 1.4, 9.2, { jaw: 1.8 }), VI('2.4 in jaw', 4.2, 1.5, 10, { jaw: 2.4 })], build: clampMeter }),
  fam({ cat: 'industrial/handheld', title: 'Generic handheld label maker', desc: (v) => `Label maker: a softened body with a raised rear, a display in a bezel, a cassette lid, a stepped ${v.cols} x ${v.rows} key grid and a cutter lever.`,
    vs: [VI('compact, 3 rows', 6.4, 3.2, 2.2, { cols: 8, rows: 3 }), VI('standard, 4 rows', 8, 3.8, 2.4, { cols: 10, rows: 4 }), VI('wide, 4 rows', 9.6, 4.2, 2.6, { cols: 12, rows: 4 }), VI('large, 5 rows', 11, 4.8, 2.8, { cols: 13, rows: 5 })], build: labelMaker }),
  fam({ cat: 'industrial/handheld', title: 'Generic handheld camp lantern', desc: () => 'Camp lantern: a flared base with switch dial and lamp, a glass globe round a light column, a ventilated cap and a swing-over bail handle.',
    vs: [VI('small, 6 in', 3, 3, 6, {}), VI('medium, 8 in', 4, 4, 8, {}), VI('standard, 10 in', 5, 5, 10, {}), VI('large, 12 in', 6, 6, 12, {}), VI('extra large, 14 in', 7, 7, 14, {})], build: lantern }),
  // ---- packaging (32)
  fam({ cat: 'industrial/packaging', title: 'Generic swing-top glass jar', desc: () => 'Glass jar: a heavy base, a shoulder to a neck, a rubber seal ring, a lid with a wire bail with clamp wires and a label panel.',
    vs: [VI('250 ml', 3, 3, 4.6, {}), VI('500 ml', 3.7, 3.7, 5.8, {}), VI('1 litre', 4.6, 4.6, 7.6, {}), VI('1.5 litre', 5.2, 5.2, 8.8, {})], build: swingJar }),
  fam({ cat: 'industrial/packaging', title: 'Generic tapered snap-lid tub', desc: () => 'Tapered tub: ribs, a rolled rim, a snap-on stepped lid and a front pull tab.',
    vs: [['4 oz', 2.9, 2.9, 2, 0, { taper: 0.78 }], ['8 oz', 3.6, 3.6, 2.8, 0, { taper: 0.78 }], ['16 oz', 4.4, 4.4, 3.8, 0, { taper: 0.8 }], ['32 oz', 5.4, 5.4, 4.9, 0, { taper: 0.8 }], ['64 oz', 7, 7, 6, 0, { taper: 0.82 }]], build: tubLid }),
  fam({ cat: 'industrial/packaging', title: 'Generic cardboard mailing tube', desc: () => 'Mailing tube: a cardboard body with a spiral seam and a label panel and two plastic end caps with ridges.',
    vs: [VI('2 x 20 in', 2.4, 2.4, 20, {}), VI('3 x 24 in', 3.4, 3.4, 24, {}), VI('4 x 30 in', 4.5, 4.5, 30, {}), VI('6 x 36 in', 6.5, 6.5, 36, {})], build: mailTube }),
  fam({ cat: 'industrial/packaging', title: 'Generic square-shouldered perfume bottle', desc: () => 'Perfume bottle: a heavy glass base with the liquid inside, a label panel, square shoulders, a metal collar with sprayer ring and a round cap.',
    vs: [VI('30 ml', 1.6, 1.1, 3.4, {}), VI('50 ml', 2, 1.3, 4.2, {}), VI('75 ml', 2.4, 1.5, 4.8, {}), VI('100 ml', 2.8, 1.7, 5.4, {})], build: perfumeBottle }),
  fam({ cat: 'industrial/packaging', title: 'Generic pizza box with open lid', desc: () => 'Pizza box: a tray with side walls and a tuck flap holding a pizza with raised crust and toppings, and the lid standing open at the back with a printed panel and vent holes.',
    vs: [VI('10 in', 10.6, 11.5, 11.4, {}), VI('12 in', 12.6, 13.5, 13.4, {}), VI('14 in', 14.6, 15.5, 15.4, {}), VI('16 in', 16.6, 17.5, 17.4, {})], build: pizzaBox }),
  fam({ cat: 'industrial/packaging', title: 'Generic paper shopping bag with rope handles', desc: () => 'Paper bag: panels with side gusset folds and a folded hem, a print patch, a flat base and two rope handles through reinforcing eyelets.',
    vs: [VI('small, 8 x 4 x 10 in', 8, 4, 12, {}), VI('medium, 10 x 5 x 13 in', 10, 5, 15.5, {}), VI('large, 13 x 6 x 16 in', 13, 6, 19, {}), VI('bottle, 5.5 x 3.5 x 14 in', 5.5, 3.5, 17, {})], build: paperBag }),
  fam({ cat: 'industrial/packaging', title: 'Generic trigger spray bottle', desc: () => 'Spray bottle: a softened body with a tapering shoulder and ringed neck, a sprayer head with barrel, nozzle and a curved trigger and a label panel.',
    vs: [VI('16 oz', 3, 4.6, 9.5, {}), VI('24 oz', 3.2, 5, 10.8, {}), VI('32 oz', 3.6, 5.4, 11.6, {}), VI('1 litre', 3.8, 5.6, 12.4, {})], build: sprayBottle }),
  fam({ cat: 'industrial/packaging', title: 'Generic long-neck beer bottle', desc: () => 'Glass bottle: a punt base, a wrapped body label, a tapering neck with a neck label and a crown cap with crimps.',
    vs: [['330 ml', 2.3, 2.3, 9, 0, {}], ['500 ml', 2.6, 2.6, 10.4, 0, {}], ['650 ml', 3, 3, 11.4, 0, {}]], build: beerBottle }),
  // ---- enclosures (33)
  fam({ cat: 'industrial/enclosures', title: 'Generic extruded aluminium case', desc: (v) => `Extruded case with ${v.fins} top fins, side grooves, two end plates with corner screws, LEDs, a port block and a rotary control.`,
    vs: [VI('small, 4 x 2.4 x 1.6 in', 4, 2.4, 1.6, { fins: 3, leds: 3 }), VI('medium, 6 x 4 x 2 in', 6, 4, 2, { fins: 5, leds: 4 }), VI('wide, 8 x 5 x 2.4 in', 8, 5, 2.4, { fins: 6, leds: 4 }), VI('large, 10 x 6 x 3 in', 10, 6, 3, { fins: 8, leds: 5 }), VI('tall, 6 x 8 x 4 in', 6, 8, 4, { fins: 5, leds: 4 })], build: extrudedCase }),
  fam({ cat: 'industrial/enclosures', title: 'Generic weatherproof socket box', desc: (v) => `Back box with a flanged sloped flip cover, a latch tab, ${v.gang} socket face${v.gang > 1 ? 's' : ''} and a cable entry.`,
    vs: [VI('1 gang', 4, 3.2, 5.6, { gang: 1 }), VI('2 gang', 6.8, 3.4, 5.6, { gang: 2 }), VI('3 gang', 9.6, 3.6, 5.6, { gang: 3 }), VI('4 gang', 12.4, 3.6, 5.6, { gang: 4 })], build: socketBox }),
  fam({ cat: 'industrial/enclosures', title: 'Generic ventilated power-supply case', desc: (v) => `Supply case with a U cover with ${v.rows} rows of ${v.slots} top vent slots, a front plate with ${v.terms} terminal blocks, four feet${v.fan ? ' and a rear fan grille' : ''}.`,
    vs: [VI('small, 4 x 2.4 in', 4, 3, 1.8, { rows: 1, slots: 6, terms: 3, fan: false }), VI('medium, 6.4 x 3.6 in', 6.4, 4, 2.2, { rows: 2, slots: 9, terms: 4, fan: false }), VI('large, 8.6 x 4.4 in', 8.6, 5, 2.8, { rows: 2, slots: 12, terms: 5, fan: false }), VI('fan cooled, 9.6 in', 9.6, 5.6, 3.2, { rows: 3, slots: 14, terms: 6, fan: true }), VI('fan cooled, 11.4 in', 11.4, 6.4, 3.6, { rows: 3, slots: 16, terms: 7, fan: true })], build: psuCase }),
  fam({ cat: 'industrial/enclosures', title: 'Generic pole-mount sunshield enclosure', desc: (v) => `Box with a gasketed door, a latch pad, a sloping sun shield and two clamp brackets with ring bands and U-bolts around a ${v.pole} in pole.`,
    vs: [['small, 8 x 6 in, 2 in pole', 8, 7, 12, 0, { pole: 2 }], ['medium, 12 x 8 in, 3 in pole', 12, 9, 16, 0, { pole: 3 }], ['large, 16 x 10 in, 4 in pole', 16, 11.5, 22, 0, { pole: 4 }], ['tall, 14 x 8 in, 4 in pole', 14, 10.5, 28, 0, { pole: 4 }]], build: poleBox }),
  fam({ cat: 'industrial/enclosures', title: 'Generic ceiling detector housing', desc: (v) => `Round detector housing: a ceiling base with screw bosses, a stepped dome with three louvre rings, ${v.vents} vent studs, a raised test button and a status lamp.`,
    vs: [VI('compact, 4.2 in', 4.2, 4.2, 1.6, { vents: 6 }), VI('standard, 4.8 in', 4.8, 4.8, 1.8, { vents: 8 }), VI('large, 5.5 in', 5.5, 5.5, 2, { vents: 10 }), VI('wide, 6.4 in', 6.4, 6.4, 2.2, { vents: 12 }), VI('tall dome, 5.2 in', 5.2, 5.2, 2.8, { vents: 10 })], build: roundDetector }),
  fam({ cat: 'industrial/enclosures', title: 'Generic louvred outdoor cabinet', desc: (v) => `Outdoor cabinet: a plinth, a body with a sloping roof and drip lip, two hinged doors with ${v.louv} louvre slats each, hinge barrels and a hasp with a padlock.`,
    vs: [VI('24 x 18 x 36 in', 24, 18, 36, { louv: 6 }), VI('30 x 20 x 42 in', 30, 20, 42, { louv: 8 }), VI('36 x 24 x 48 in', 36, 24, 48, { louv: 9 }), VI('48 x 24 x 54 in', 48, 24, 54, { louv: 10 }), VI('60 x 28 x 60 in', 60, 28, 60, { louv: 12 })], build: louvreCabinet }),
  fam({ cat: 'industrial/enclosures', title: 'Generic hygienic sloped-top cabinet', desc: (v) => `Stainless cabinet: four conical feet, a shell with a sloped top, a gasketed door with ${v.clamps} swing clamps, hinge barrels and cable glands underneath.`,
    vs: [VI('16 x 10 x 20 in, 2 clamps', 16, 10, 20, { clamps: 2 }), VI('20 x 12 x 24 in, 2 clamps', 20, 12, 24, { clamps: 2 }), VI('24 x 14 x 30 in, 3 clamps', 24, 14, 30, { clamps: 3 }), VI('30 x 16 x 36 in, 3 clamps', 30, 16, 36, { clamps: 3 }), VI('36 x 18 x 42 in, 4 clamps', 36, 18, 42, { clamps: 4 })], build: hygieneBox }),
];
export default FAMS.map((f) => ({ ...f, build: relief(f.build) }));
