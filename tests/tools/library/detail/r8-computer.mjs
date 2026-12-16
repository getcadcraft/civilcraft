/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, computer: 191 more objects (desktop and display gear, PC parts and peripherals, data-centre and rack gear, network and telecom equipment). Original geometry; generic size classes, no makers or models. */
import { fam } from './r4-kit.mjs';
import { loft } from './com-core.mjs';

const IN = 25.4, m = Math, U = 44.45;

// ------------------------------------------------------------------------------------------ helpers
function rr(x0, z0, x1, z1, r, n = 4) {
  r = m.min(r, (x1 - x0) / 2 - 0.01, (z1 - z0) / 2 - 0.01); const p = [];
  for (const [cx, cz, a0] of [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 90], [x0 + r, z0 + r, 180], [x1 - r, z0 + r, 270]]) for (let i = 0; i <= n; i++) { const t = ((a0 + (90 * i) / n) * m.PI) / 180; p.push([cx + r * m.cos(t), cz + r * m.sin(t)]); }
  return p;
}
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
const plate = (a, x0, z0, x1, z1, y0, y1, r = 20) => prismY(a, rr(x0, z0, x1, z1, r), y0, y1);
function slab(a, x0, y0, x1, y1, z0, z1, r = 20) { a.prism(rr(x0, y0, x1, y1, r), z0, z1); a.poly(rr(x0, y0, x1, y1, r)); }
function rotRect(a, cx, cy, w, d, ang, z0, z1) {
  const c = m.cos(ang), s = m.sin(ang), p = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
  a.prism(p, z0, z1);
}
function ribs(a, x0, z0, x1, z1, y, n, hor = true, t = 3, dy = 3) {
  for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; if (hor) a.box(x0, y, z0 + (z1 - z0) * f - t / 2, x1, y + dy, z0 + (z1 - z0) * f + t / 2); else a.box(x0 + (x1 - x0) * f - t / 2, y, z0, x0 + (x1 - x0) * f + t / 2, y + dy, z1); }
}
function fan(a, x, z, r, y0, y1) { a.ycyl(y0, y1, x, z, r, 20); a.ycyl(y0, y1 + 0.5, x, z, r * 0.22, 10); for (const t of [0, 1]) a.box(x - (t ? r * 0.9 : 3), y0, z - (t ? 3 : r * 0.9), x + (t ? r * 0.9 : 3), y1 + 0.4, z + (t ? 3 : r * 0.9)); }
function feet(a, x0, x1, y0, y1, r = 12, h = 10) { for (const x of [x0, x1]) for (const y of [y0, y1]) a.cyl(x, y, a.Z0, a.Z0 + h, r, 8); }
function ears(a, u, y = a.YF, t = 3) {
  const ear = (a.W - 17.75 * IN) / 2 > 12 ? (a.W - 17.75 * IN) / 2 : 14;
  for (const [x0, x1] of [[a.X0, a.X0 + ear], [a.X1 - ear, a.X1]]) { a.box(x0, y, a.Z0 + 0.5, x1, y + t, a.Z1 - 0.5); for (let i = 0; i < u; i++) for (const zz of [0.17, 0.83]) a.box(x0 + 3, y - 0.8, a.Z0 + (i + zz) * U - 4, x1 - 3, y + t, a.Z0 + (i + zz) * U + 4); }
  return ear;
}
const led = (a, x, z, y, r = 2) => a.ycyl(y, y + 1.4, x, z, r, 6);
const uh = (u) => m.round((u * 1.75 - 0.03) * 100) / 100;
/** a row of n small openings across a face */
function ports(a, x0, x1, z0, z1, y, n, dy = 4) { const w = (x1 - x0) / n; for (let i = 0; i < n; i++) a.box(x0 + i * w + w * 0.12, y, z0, x0 + (i + 1) * w - w * 0.12, y + dy, z1); }
/** a frustum between a rectangle [x0,z0,x1,z1] at y0 and another at y1 */
function frus(a, r0, y0, r1, y1) {
  const pts = [[r0[0], y0, r0[1]], [r0[2], y0, r0[1]], [r0[2], y0, r0[3]], [r0[0], y0, r0[3]], [r1[0], y1, r1[1]], [r1[2], y1, r1[1]], [r1[2], y1, r1[3]], [r1[0], y1, r1[3]]];
  const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / 8);
  const tri = (i, j, k) => { const A = pts[i], B = pts[j], C = pts[k], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; a.t.push(n[0] * (A[0] - c[0]) + n[1] * (A[1] - c[1]) + n[2] * (A[2] - c[2]) >= 0 ? [A, B, C] : [A, C, B]); };
  for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) { tri(f[0], f[1], f[2]); tri(f[0], f[2], f[3]); }
}
/** a conical dish opening toward -y: apex at y1 (back), rim at y0 (front) */
function dish(a, x, z, r, y0, y1) { a.add(tube2([[x, y1, z], [x, y0, z]], [r * 0.12, r])); a.ycyl(y0, y0 + 4, x, z, r + 2, 28); }
import { tube as tube2 } from './com-core.mjs';

// ------------------------------------------------------------------------------------------ desktop
/** a curved ultrawide monitor: bent bezel built from short flat segments, glass, rear hump, neck and foot */
function curved(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a, N = 16, t = 26, hw = W / 2, sag = W * W / (8 * v.R), ph = v.ph * IN, pz0 = Z1 - ph, y0 = YF + 6;
  const yy = (x) => y0 + sag * (1 - ((x - cx) / hw) ** 2);
  a.outline('EQUIP-DETAIL');
  for (let i = 0; i < N; i++) {
    const x0 = X0 + (W * i) / N, x1 = X0 + (W * (i + 1)) / N;
    a.prism([[x0, yy(x0)], [x1, yy(x1)], [x1, yy(x1) + t], [x0, yy(x0) + t]], pz0, Z1);
    a.line(x0, yy(x0), x1, yy(x1), 'EQUIP'); a.line(x0, yy(x0) + t, x1, yy(x1) + t, 'EQUIP');
    const g0 = m.max(x0, X0 + 12), g1 = m.min(x1, X1 - 12);
    if (g1 > g0) a.prism([[g0, yy(g0) - 1.6], [g1, yy(g1) - 1.6], [g1, yy(g1) + 1], [g0, yy(g0) + 1]], pz0 + 12, Z1 - 9);
  }
  a.line(X0, yy(X0), X0, yy(X0) + t); a.line(X1, yy(X1), X1, yy(X1) + t);
  const yb = yy(cx) + t;
  a.box(cx - W * 0.1, yb, pz0 + ph * 0.18, cx + W * 0.1, yb + 24, pz1(ph, pz0, 0.78));
  a.box(cx - 32, yb + 14, Z0 + 26, cx + 32, yb + 44, pz0 + ph * 0.5);
  slab(a, cx - W * 0.17, YF + D * 0.22, cx + W * 0.17, YB - 6, Z0, Z0 + 16, 30);
  a.box(cx - 44, yb + 8, Z0 + 16, cx + 44, yb + 48, Z0 + 40);
  a.box(cx - 24, yy(cx) - 2, pz0 - 0.1, cx + 24, yy(cx) + 4, pz0 + 6);
  ports(a, cx - W * 0.08, cx + W * 0.08, pz0 + ph * 0.24, pz0 + ph * 0.3, yb + 24, 6, 6);
  a.log(`Added the ${v.R} R curved bezel built from ${N} segments with glass, the rear housing with ports, a neck and a flat foot (plan and 3D).`);
}
const pz1 = (ph, pz0, f) => pz0 + ph * f;
const uw = (diag, ar, R) => { const k = ar === 'a' ? [0.919, 0.394] : [0.963, 0.271]; const w = diag * k[0], ph = diag * k[1]; return { w: m.round(w * 10) / 10, ph: m.round(ph * 10) / 10, h: m.round((ph + 4.2) * 10) / 10, R }; };

/** a liquid-cooled gaming tower: mesh front, top radiator with fans, glass side, rear plate and feet */
function lctower(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, fz = 14, zt = Z1 - 12;
  a.outline(); a.prism(rr(X0, YF + 4, X1, YB, 12), Z0 + fz, zt); a.poly(rr(X0, YF + 4, X1, YB, 12));
  feet(a, X0 + 40, X1 - 40, YF + 50, YB - 50, 12, fz);
  ribs(a, X0 + 24, Z0 + fz + 50, X1 - 24, zt - 40, YF, 18, true, 4, 4);
  a.box(X0 + 6, YF, Z0 + fz + 30, X0 + 14, YF + 2, zt - 24);  // light strip
  a.box(X0 + 20, YF, zt - 22, X1 - 20, YF + 4, zt);
  // top: radiator with fans
  a.box(X0 + 30, YF + 30, zt, X1 - 30, YB - 30, Z1);
  const r = m.min(60, (W - 90) / 2), n = v.fans, span = YB - 30 - YF - 30, step = span / n;
  for (let i = 0; i < n; i++) { const y = YF + 30 + step * (i + 0.5); a.cyl(cx, y, Z1 - 4, Z1 - 2, r, 22); a.cyl(cx, y, Z1 - 2, Z1, r * 0.2, 8); a.circ(cx, y, r, 'EQUIP-DETAIL'); a.box(cx - r * 0.9, y - 2, Z1 - 2.4, cx + r * 0.9, y + 2, Z1 - 0.6); a.box(cx - 2, y - r * 0.9, Z1 - 2.4, cx + 2, y + r * 0.9, Z1 - 0.6); }
  a.cyl(cx + W * 0.28, YF + 22, zt - 4, zt, 9, 12);
  for (const i of [0, 1]) a.box(cx - W * 0.2 + i * 28, YF + 6, zt - 26, cx - W * 0.2 + i * 28 + 20, YF + 14, zt - 16);
  // glass panel on the +X side
  a.frame(X1 - 4, Z0 + fz + 16, X1, zt - 16, YF + 50, YB - 20, 10); a.box(X1 - 3, YF + 54, Z0 + fz + 26, X1 - 1, YB - 24, zt - 26);
  a.tube([[X0 + 70, YB - 36, zt], [X0 + 70, YB - 8, zt - 6], [X0 + 70, YB - 8, zt - 70]], [6, 6, 6], 8);
  a.tube([[X0 + 100, YB - 36, zt], [X0 + 100, YB - 8, zt - 6], [X0 + 100, YB - 8, zt - 70]], [6, 6, 6], 8);
  a.box(X0 + 12, YB - 3, Z0 + fz + 10, X0 + W * 0.48, YB, Z0 + fz + 100); a.ycyl(YB - 4, YB, X0 + W * 0.24, Z0 + fz + 55, 40, 16);
  for (let i = 0; i < v.slots; i++) a.box(X0 + 14 + i * 18, YB - 3, Z0 + fz + 160, X0 + 28 + i * 18, YB, Z0 + fz + 190 + 60);
  a.box(X1 - W * 0.4, YB - 3, zt - 140, X1 - 14, YB, zt - 40); ports(a, X1 - W * 0.38, X1 - 18, zt - 120, zt - 104, YB - 3, 6, 3);
  a.log(`Added the mesh front with a light strip, a top radiator with ${n} fans and two coolant hoses, power button and ports, glass side panel, rear power supply and ${v.slots} expansion slots (plan and 3D).`);
}

/** a small form factor PC: rounded body, vented top, side perforation, front ports, feet and an optional handle */
function sff(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, fz = 8, zt = v.handle ? Z1 - 16 : Z1;
  a.outline(); a.prism(rr(X0, YF, X1, YB, m.min(W, D) * 0.07), Z0 + fz, zt); a.poly(rr(X0, YF, X1, YB, m.min(W, D) * 0.07));
  feet(a, X0 + 24, X1 - 24, YF + 24, YB - 24, 8, fz);
  const topr = (x0, y0, x1, y1) => { const n = m.floor((y1 - y0) / 8); for (let i = 0; i < n; i++) a.box(x0, y0 + i * 8 + 2, zt - 1.2, x1, y0 + i * 8 + 5, zt + 0.0); };
  a.box(X0 + W * 0.18, YF + D * 0.2, zt - 1, X1 - W * 0.18, YB - D * 0.2, zt); topr(X0 + W * 0.2, YF + D * 0.22, X1 - W * 0.2, YB - D * 0.22);
  for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) a.box(X1 - 1.6, YF + D * 0.2 + i * (D * 0.6 / 7), Z0 + fz + (zt - Z0 - fz) * (0.3 + 0.16 * k), X1, YF + D * 0.2 + i * (D * 0.6 / 7) + 6, Z0 + fz + (zt - Z0 - fz) * (0.3 + 0.16 * k) + 14);
  a.cyl(X0 + W * 0.22, YF + 3, zt - 16, zt - 15, 0.01, 3); a.ycyl(YF, YF + 3, X0 + W * 0.2, zt - (zt - Z0) * 0.22, m.min(14, H * 0.07), 14);
  for (const i of [0, 1]) a.box(cx + i * 36 - 4, YF - 0.5, zt - (zt - Z0) * 0.28, cx + i * 36 + 20, YF + 8, zt - (zt - Z0) * 0.18);
  a.ycyl(YF, YF + 3, cx + 90, zt - (zt - Z0) * 0.23, 5, 8);
  a.box(X0 + W * 0.15, YB - 2, Z0 + fz + 10, X1 - W * 0.15, YB, zt - 14); ports(a, X0 + W * 0.2, X1 - W * 0.2, zt - 60, zt - 42, YB - 3, 6, 3);
  if (v.handle) { a.tube([[cx - W * 0.28, YB - D * 0.5, zt], [cx - W * 0.28, YB - D * 0.5, Z1 - 4], [cx + W * 0.28, YB - D * 0.5, Z1 - 4], [cx + W * 0.28, YB - D * 0.5, zt]], [5, 5, 5, 5], 8); }
  a.log(`Added the rounded body with a vented top, side perforation, power button and front ports, rear ports and four feet${v.handle ? ', and a carry handle' : ''} (plan and 3D).`);
}

/** a single-board computer bare or in a case: PCB with SoC, memory, stacked USB, network jack, headers, card slot */
function sbc(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (!v.cased) {
    for (const [x, y] of [[X0 + 6, YF + 6], [X1 - 6, YF + 6], [X0 + 6, YB - 6], [X1 - 6, YB - 6]]) { a.cyl(x, y, Z0, Z0 + 4, 2.6, 8); a.circ(x, y, 2.6, 'EQUIP-DETAIL'); }
    a.prism(rr(X0, YF, X1, YB, 3), Z0 + 4, Z0 + 5.6); a.poly(rr(X0, YF, X1, YB, 3));
    a.box(X0 + W * 0.3, cy - 8, Z0 + 5.6, X0 + W * 0.3 + 15, cy + 7, Z0 + 5.6 + 3); a.box(X0 + W * 0.3 + 2, cy - 6, Z0 + 8.6, X0 + W * 0.3 + 13, cy + 5, Z0 + 10.2);
    a.box(X0 + W * 0.52, cy - 6, Z0 + 5.6, X0 + W * 0.52 + 14, cy + 6, Z0 + 5.6 + 1.2);
    const ns = v.usb / 2; for (let i = 0; i < ns; i++) a.box(X1 - 17, YF + 3 + i * 15.5, Z0 + 5.6, X1, YF + 3 + i * 15.5 + 14.5, Z0 + 5.6 + 15.5);
    if (D > 40) a.box(X1 - 21, YF + 3 + ns * 15.5 + 2, Z0 + 5.6, X1, YF + 3 + ns * 15.5 + 2 + 16, Z0 + 5.6 + 13.5);
    a.box(X0 + 12, YB - 6, Z0 + 5.6, X0 + 12 + 51, YB - 1, Z0 + 5.6 + 8.5);
    for (let i = 0; i < 20; i++) for (const r of [0, 1]) a.cyl(X0 + 13 + i * 2.54, YB - 5.2 + r * 2.54 - 1.27, Z0 + 14, Z0 + 18, 0.45, 4);
    for (let i = 0; i < 2; i++) a.box(X0 + W * 0.62 + i * 14, YF, Z0 + 5.6, X0 + W * 0.62 + i * 14 + 9, YF + 6, Z0 + 5.6 + 3.5);
    a.box(X0 + W * 0.47, YF, Z0 + 5.6, X0 + W * 0.47 + 9, YF + 7, Z0 + 5.6 + 3.2);
    a.box(X0 - 0 + 2, cy - 12, Z0 + 5.6, X0 + 14, cy + 12, Z0 + 5.6 + 3);
    a.log(`Added the board on four standoffs with the processor under a heat-spreader, a memory chip, ${v.usb} USB ports in stacked pairs, a network jack, a 40-pin header, display and power connectors and a card slot (plan and 3D).`);
  } else {
    a.prism(rr(X0, YF, X1, YB, 5), Z0 + 3, Z1 - 6); a.poly(rr(X0, YF, X1, YB, 5));
    a.prism(rr(X0 + 1.5, YF + 1.5, X1 - 1.5, YB - 1.5, 4), Z1 - 6, Z1);
    for (let i = 0; i < 8; i++) a.box(X0 + 8 + i * ((W - 16) / 8) + 1, YF + 10, Z1 - 0.6, X0 + 8 + (i + 1) * ((W - 16) / 8) - 1, YB - 10, Z1);
    for (const [x, y] of [[X0 + 5, YF + 5], [X1 - 5, YF + 5], [X0 + 5, YB - 5], [X1 - 5, YB - 5]]) a.cyl(x, y, Z0, Z0 + 3, 3.4, 8);
    for (let i = 0; i < 4; i++) a.box(X1, YF + 8 + i * 15, Z0 + 8, X1, YF + 8 + i * 15 + 12, Z0 + 20);
    a.box(X1 - 1, YF + 7, Z0 + 8, X1, YB - 7, Z0 + 20);
    ports(a, X1 - 0.5, X1, Z0 + 9, Z0 + 18, YF + 8, 1, 0.01);
    a.box(X0, YF + 6, Z0 + 10, X0 + 1.4, YF + 20, Z0 + 18); a.box(X0, cy, Z0 + 10, X0 + 1.4, cy + 20, Z0 + 18);
    led(a, X0 + 12, Z1 - 1, YF + 2, 1.2);
    a.log('Added the two-part case with a vented lid, side port cutouts, a card slot opening and four feet (plan and 3D).');
  }
}

/** two monitors on one pole: base plate, pole, arms and two panels side by side or stacked */
function dualmon(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a, pw = v.pw, ph = v.ph, t = 24, py = YF + 8, poleY = YB - 36;
  a.outline('EQUIP-DETAIL');
  slab(a, cx - 90, poleY - 70, cx + 90, YB - 6, Z0, Z0 + 14, 14); a.cyl(cx, poleY, Z0 + 14, Z1 - (v.stack ? ph + 20 : ph * 0.5) , 24, 14);
  a.cyl(cx, poleY, Z0 + 14, Z0 + 26, 36, 14);
  const mons = v.stack ? [[cx, Z0 + 150, 0], [cx, Z0 + 150 + ph + 40, 1]] : [[cx - pw / 2 - 8, Z1 - ph, 0], [cx + pw / 2 + 8, Z1 - ph, 1]];
  for (const [mx, mz] of mons) {
    plate(a, mx - pw / 2, mz, mx + pw / 2, mz + ph, py, py + t, 14); plate(a, mx - pw / 2 + 10, mz + 10, mx + pw / 2 - 10, mz + ph - 7, py - 1.5, py, 6);
    a.box(mx - 50, py + t, mz + ph / 2 - 50, mx + 50, py + t + 8, mz + ph / 2 + 50);
    const ax = (cx + mx) / 2;
    a.box(m.min(cx, mx) - 16, py + t + 8, mz + ph / 2 - 16, m.max(cx, mx) + 16, py + t + 8 + 22, mz + ph / 2 + 16);
    a.box(cx - 30, py + t + 8, mz + ph / 2 - 20, cx + 30, poleY + 4, mz + ph / 2 + 20);
    a.box(mx - 18, py + t + 8, mz + ph / 2 - 30, mx + 18, py + t + 8 + 26, mz + ph / 2 + 30); void ax;
    led(a, mx + pw * 0.4, mz + 4, py - 1.4, 1.8);
    a.rect(mx - pw / 2, py, mx + pw / 2, py + t, 'EQUIP');
  }
  a.log(`Added ${v.stack ? 'two stacked' : 'two side-by-side'} flat panels with bezels and glass, rear mounts, two arm clamps on a round pole and a weighted base plate (plan and 3D).`);
}
const dm = (diag, stack) => { const pw = diag * 0.872 * IN, ph = diag * 0.49 * IN; return { pw, ph, stack, w: m.round(((stack ? pw : pw * 2 + 16 + 20) / IN + 1) * 10) / 10, h: m.round((stack ? 2 * ph / IN + 9.5 : ph / IN + 9) * 10) / 10 }; };

/** a closed laptop: slim base and lid with a seam, hinge, feet, vent slit, side ports and a logo disc */
function closedlap(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, fz = 3.5, seam = Z0 + fz + (H - fz) * v.base;
  a.outline(); a.prism(rr(X0, YF, X1, YB, 14, 3), Z0 + fz, seam - 0.8); a.poly(rr(X0, YF, X1, YB, 14, 3));
  a.prism(rr(X0 + 0.5, YF + 0.5, X1 - 0.5, YB - 0.5, 14, 3), seam + 0.8, Z1);
  a.box(X0 + 20, YB - 9, seam - 2, X1 - 20, YB, seam + 2); a.xcyl(X0 + 30, X1 - 30, YB - 5, seam, 3.4, 10);
  for (const x of [X0 + 24, X1 - 24]) for (const y of [YF + 20, YB - 24]) a.cyl(x, y, Z0, Z0 + fz, 5, 8);
  a.cyl(cx, cy, Z1, Z1 + 0, 0.01, 3); a.circ(cx, cy, W * 0.055, 'EQUIP-DETAIL'); a.cyl(cx, cy, Z1 - 0.5, Z1, W * 0.055, 20);
  for (const s of [X0, X1]) for (let i = 0; i < v.ports; i++) { const x = s === X0 ? X0 : X1 - 1; a.box(x, YF + D * 0.2 + i * 18, Z0 + fz + 2, x + 1, YF + D * 0.2 + i * 18 + 12, Z0 + fz + 5.5); }
  for (let i = 0; i < 9; i++) a.box(X0 + W * 0.3 + i * (W * 0.4 / 9) , YB - 2, Z0 + fz + 1, X0 + W * 0.3 + i * (W * 0.4 / 9) + 3, YB, seam - 3);
  a.box(cx - 14, YF, seam - 1, cx + 14, YF + 2, seam + 0.8);
  a.log(`Added the base and lid with a seam, a hinge strip with barrel, four feet, ${v.ports} side port cutouts a side, rear vent slits and a logo disc (plan and 3D).`);
}

/** a vintage beige desktop: horizontal case with drive bays, tube monitor on top, swivel base; or a single-shell all-in-one */
function retro(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  const side = v.kind === 'tower', aio = v.kind === 'aio';
  const cz = aio ? Z0 + H * 0.0 : (side ? Z1 : Z0 + v.ch), cw = side ? W * 0.4 : W;
  const mx0 = side ? X0 + W * 0.43 : X0 + W * 0.04, mx1 = side ? X1 - W * 0.02 : X1 - W * 0.04, my0 = YF + D * 0.04;
  if (!aio) {
    const cx1 = side ? X0 + cw : X1, hh = side ? H : v.ch;
    a.prism(rr(X0, YF, cx1, YB, 6), Z0, Z0 + hh); a.poly(rr(X0, YF, cx1, YB, 6));
    const bw = (cx1 - X0) * 0.72, bx = X0 + (cx1 - X0) * 0.14, nb = side ? 3 : 2;
    for (let i = 0; i < nb; i++) { const zz = side ? Z1 - 70 - i * 60 : Z0 + hh * 0.5 - 14; const x0 = side ? bx : bx + i * (bw / 2 + 4); const x1 = side ? bx + bw : x0 + bw / 2 - 4; a.box(x0, YF - 1, zz, x1, YF + 3, zz + (side ? 40 : 30)); a.box(x0 + (x1 - x0) * 0.1, YF - 2, zz + (side ? 18 : 12), x1 - (x1 - x0) * 0.1, YF + 3, zz + (side ? 22 : 15)); }
    const fx = side ? bx : bx; a.box(fx, YF - 1, side ? Z1 - 250 : Z0 + 14, fx + 70, YF + 3, side ? Z1 - 240 : Z0 + 24);
    a.box(cx1 - (cx1 - X0) * 0.2, YF - 2, side ? Z1 - 300 : Z0 + hh * 0.2, cx1 - (cx1 - X0) * 0.08, YF + 3, side ? Z1 - 270 : Z0 + hh * 0.2 + 22);
    led(a, cx1 - (cx1 - X0) * 0.25, side ? Z1 - 320 : Z0 + hh * 0.7, YF - 1.4, 3); led(a, cx1 - (cx1 - X0) * 0.25 + 10, side ? Z1 - 320 : Z0 + hh * 0.7, YF - 1.4, 3);
    ribs(a, X0 + 20, Z0 + 12, cx1 - 20, Z0 + hh - 12, YB - 2, 5, true, 3, 2);
    for (const [x, y] of [[X0 + 20, YF + 20], [cx1 - 20, YF + 20], [X0 + 20, YB - 20], [cx1 - 20, YB - 20]]) a.cyl(x, y, Z0, Z0 + 4, 6, 6);
  }
  // monitor
  const z0m = aio ? Z0 + 12 : (side ? Z0 + 70 : Z0 + v.ch), zt = Z1, bw = mx1 - mx0, bh = zt - z0m - (aio ? 0 : 0) - (aio ? 0 : 0);
  const by = my0 + D * 0.2, bz0 = aio ? Z0 + 6 : z0m + 42;
  plate(a, mx0, bz0, mx1, zt, YF + (aio ? 3 : D * 0.04 + 3), by, 22);
  plate(a, mx0 + bw * 0.07, bz0 + (zt - bz0) * 0.2 + (aio ? 80 : 0), mx1 - bw * 0.07, zt - (zt - bz0) * 0.08, YF + (aio ? 0 : D * 0.04) - 0, YF + (aio ? 0 : D * 0.04) + 3, 24);
  const mcx = (mx0 + mx1) / 2;
  frus(a, [mx0 + bw * 0.04, bz0 + 12, mx1 - bw * 0.04, zt - 12], by, [mcx - bw * 0.3, bz0 + (zt - bz0) * 0.3, mcx + bw * 0.3, zt - (zt - bz0) * 0.25], YB - D * 0.04);
  if (aio) { a.box(mx0 + bw * 0.08, YF, bz0 + 14, mx0 + bw * 0.55, YF + 4, bz0 + 40); a.box(mx0 + bw * 0.6, YF - 1, bz0 + 18, mx0 + bw * 0.7, YF + 4, bz0 + 34); } else { a.cyl(mcx, (YF + YB) / 2, z0m, z0m + 42, bw * 0.12, 12); a.cyl(mcx, (YF + YB) / 2 + D * 0.05, z0m, z0m + 8, bw * 0.3, 20); }
  for (let i = 0; i < 4; i++) a.box(mx1 - bw * 0.35 + i * 14, YF + D * 0.04 + 3, bz0 + 4, mx1 - bw * 0.35 + i * 14 + 8, YF + D * 0.04 + 6.5, bz0 + 10);
  led(a, mx1 - bw * 0.06, bz0 + 8, YF + D * 0.04 + 3, 2.6);
  a.log(`Added ${aio ? 'a beige shell with a tube screen, bezel controls and a drive bay row under it' : 'the beige case with drive bays, a power button, status lights and rear vents, and the tube monitor with a bezel, controls, tapering rear cone and a swivel base'} (plan and 3D).`);
}

/** a VESA wall arm: wall plate, one or two jointed arms (or a gas spring arm), tilt knuckle and a 100 mm head plate */
function vesa(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, zc = (Z0 + Z1) / 2, wp = m.min(W * 0.22, 60);
  a.outline('EQUIP-DETAIL'); plate(a, cx - wp, Z0, cx + wp, Z1, YB - 8, YB, 8);
  for (const z of [Z0 + 14, Z1 - 14]) for (const s of [-1, 1]) a.ycyl(YB - 12, YB - 8, cx + s * wp * 0.6, z, 4, 8);
  const arms = v.dual ? [-1, 1] : [0];
  for (const k of arms) {
    const ox = k * (W * 0.26), L1 = (D - 40) * (v.segs > 1 ? 0.5 : 0.92);
    const p0 = [cx + ox, YB - 18], p1 = [cx + ox, YB - 14 - L1];
    a.cyl(p0[0], p0[1], zc - 22, zc + 22, 12, 14);
    a.box(p1[0] - 12, p1[1], zc - 12, p1[0] + 12, p0[1], zc + 12); a.line(p0[0], p0[1], p1[0], p1[1], 'EQUIP');
    let end = p1, ez = zc;
    if (v.spring) { a.cyl(p0[0] + 0, p0[1] - L1 * 0.1, zc + 12, zc + 24, 7, 8); a.tube([[p0[0], p0[1] - L1 * 0.15, zc + 20], [p1[0], p1[1] + 20, zc - 4]], [8, 8], 10); }
    if (v.segs > 1) { const L2 = (D - 40) - L1, sx = m.min(W * 0.2, 120) * (k || 1); const p2 = [p1[0] + sx, p1[1] - L2 * 0.9]; a.cyl(p1[0], p1[1], zc - 24, zc + 24, 12, 14); a.tube([[p1[0], p1[1], zc], [p2[0], p2[1], zc]], [13, 13], 10); a.line(p1[0], p1[1], p2[0], p2[1], 'EQUIP'); end = p2; }
    a.cyl(end[0], end[1], zc - 24, zc + 24, 12, 14);
    a.xcyl(end[0] - 20, end[0] + 20, end[1] - 22, zc, 9, 10);
    const hp = Z1 - zc - 6; void hp;
    a.box(end[0] - 50, end[1] - 34, zc - 50, end[0] + 50, end[1] - 28, zc + 50);
    for (const sx of [-37.5, 37.5]) for (const sz of [-37.5, 37.5]) a.ycyl(end[1] - 38, end[1] - 34, end[0] + sx, zc + sz, 4.5, 8);
  }
  a.log(`Added the ${v.segs > 1 ? 'two-joint' : 'single'} ${v.spring ? 'gas-spring ' : ''}arm${v.dual ? 's' : ''} on a wall plate with four screws, pivot barrels, a tilt knuckle and a 100 mm bolt-hole head plate (plan and 3D).`);
}

/** a tablet in a stand: arm, gooseneck, folding wedge or tall floor pole, each holding a tablet in a lipped cradle */
function tabstand(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, tw = v.tw * IN, th = v.th * IN, t = 8;
  a.outline('EQUIP-DETAIL');
  const tab = (x, y, z, ty = 0) => { prismY(a, rr(x - tw / 2, z, x + tw / 2, z + th, 12), y, y + t); prismY(a, rr(x - tw / 2 + 8, z + 8, x + tw / 2 - 8, z + th - 8, 6), y - 1, y); a.box(x - tw / 2, y - 3, z - 4, x + tw / 2, y + 2, z + 2); a.box(x - tw / 2 - 2, y - 3, z, x - tw / 2 + 2, y + 2, z + 14); a.box(x + tw / 2 - 2, y - 3, z, x + tw / 2 + 2, y + 2, z + 14); void ty; };
  if (v.kind === 'wedge') {
    prismX(a, [[YF, Z0], [YB, Z0], [YB, Z0 + 20], [YF + 30, Z0 + 20]], X0 + 10, X1 - 10); prismX(a, [[YF + 30, Z0 + 20], [YB, Z0 + 20], [YB - 10, Z1 - 30], [YB - 30, Z1 - 30]], X0 + 14, X1 - 14);
    prismX(a, [[YF, Z0], [YF + 30, Z0], [YF + 30, Z0 + 38], [YF, Z0 + 38]], X0 + 14, X1 - 14); a.box(X0 + 16, YF, Z0 + 38, X1 - 16, YF + 12, Z0 + 52);
    tab(cx, YF + 14, Z0 + 42);
    a.log('Added the folding A-frame base with a front lip, a leaning back plate and the tablet seated in the lip (plan and 3D).');
  } else if (v.kind === 'pole') {
    slab(a, cx - 200, YB - 360, cx + 200, YB - 10, Z0, Z0 + 20, 30); a.cyl(cx, YB - 185, Z0 + 20, Z0 + 40, 90, 20); a.cyl(cx, YB - 185, Z0 + 20, Z1 - th - 70, 34, 16);
    a.box(cx - 60, YB - 235, Z1 - th - 90, cx + 60, YB - 120, Z1 - th - 60); a.box(cx - 40, YB - 235, Z1 - th - 60, cx + 40, YB - 215, Z1 - th - 10);
    tab(cx, YB - 250, Z1 - th - 60); a.line(cx - tw / 2, YB - 250, cx + tw / 2, YB - 250);
    a.log('Added the plate base with a collar, the tall round pole, a head block and the tablet in a lipped cradle with side clips (plan and 3D).');
  } else if (v.kind === 'goose') {
    slab(a, cx - 90, YB - 200, cx + 90, YB - 20, Z0, Z0 + 16, 20);
    a.tube([[cx, YB - 110, Z0 + 16], [cx, YB - 110, Z0 + H * 0.5], [cx, YB - 150, Z0 + H * 0.78], [cx, YF + 110, Z1 - th * 0.55]], [14, 7, 7, 7], 8);
    a.box(cx - 70, YF + 98, Z1 - th * 0.55 - 40, cx + 70, YF + 120, Z1 - th * 0.55 + 40); tab(cx, YF + 80, Z1 - th - 4);
    a.log('Added the weighted round base, a flexible neck with bends, a clamp block and the tablet in a lipped cradle (plan and 3D).');
  } else {
    slab(a, cx - 110, YB - 260, cx + 110, YB - 20, Z0, Z0 + 14, 24); a.cyl(cx, YB - 140, Z0 + 14, Z0 + 110, 20, 12); a.ycyl(YB - 150, YB - 120, cx, Z0 + 110, 18, 12);
    a.tube([[cx, YB - 140, Z0 + 110], [cx, YF + 140, Z0 + 150]], [10, 10], 8); a.ycyl(YF + 120, YF + 150, cx, Z0 + 150, 16, 12);
    tab(cx, YF + 90, Z0 + 150 - 10); a.line(cx, YB - 140, cx, YF + 140);
    a.log('Added the weighted round base, a two-joint desk arm with pivot knobs and the tablet in a lipped cradle (plan and 3D).');
  }
}

// ------------------------------------------------------------------------------------------ peripherals
/** a split ergonomic keyboard: two angled halves with key grids, a thumb cluster and optional wrist pads */
function splitkb(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, cols = v.cols, ang = 0.2, kw = 17.5, kh = 17.5, gap = 1.6;
  a.outline('EQUIP-DETAIL'); const hw = (W - v.gap) / 2;
  for (const s of [-1, 1]) {
    const ox = cx + s * (v.gap / 2 + hw / 2), oy = YF + D * (v.wrist ? 0.62 : 0.5), an = -s * ang;
    rotRect(a, ox, oy, hw - 22, D * (v.wrist ? 0.6 : 0.8), an, Z0 + 3, Z0 + 14);
    const c = m.cos(an), sn = m.sin(an);
    for (let r = 0; r < 4; r++) for (let k = 0; k < cols; k++) { const lx = (k - (cols - 1) / 2) * (kw + gap), ly = (1.5 - r) * (kh + gap) + 6, x = ox + lx * c - ly * sn, y = oy + lx * sn + ly * c; rotRect(a, x, y, kw, kh, an, Z0 + 14, Z0 + 14 + 8 + (r === 1 ? 1.2 : 0)); }
    for (let k = 0; k < 3; k++) { const lx = (k - 1) * (kw * 1.3 + gap) - s * 6, ly = -2.5 * (kh + gap) + 6, x = ox + lx * c - ly * sn, y = oy + lx * sn + ly * c; rotRect(a, x, y, kw * 1.3, kh, an, Z0 + 14, Z0 + 22); }
    if (v.wrist) { const lx = 0, ly = -D * 0.47 + 0, x = ox + lx * c - ly * sn - s * 0, y = YF + 36 + 0; rotRect(a, ox, y, hw * 0.7, 56, an * 0.4, Z0, Z0 + 18); void x; void lx; }
    a.poly([[ox - hw / 2, oy - D * 0.3], [ox + hw / 2, oy - D * 0.3], [ox + hw / 2, oy + D * 0.3], [ox - hw / 2, oy + D * 0.3]].map(([x, y]) => [ox + (x - ox) * c - (y - oy) * sn, oy + (x - ox) * sn + (y - oy) * c]), 'EQUIP-DETAIL');
  }
  a.tube([[cx - v.gap / 2 + 4, YB - 20, Z0 + 8], [cx, YB - 8, Z0 + 8], [cx + v.gap / 2 - 4, YB - 20, Z0 + 8]], [2.4, 2.4, 2.4], 6);
  a.log(`Added two angled halves with ${cols * 4 + 3} keys each in a staggered grid with a thumb cluster${v.wrist ? ', cushioned wrist pads' : ''} and a link cable (plan and 3D).`);
}

/** a game controller: body, grips, two sticks, direction pad, four face buttons, shoulder buttons; or an arcade stick box */
function gamepad(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline('EQUIP-DETAIL');
  if (v.stick) {
    a.prism(rr(X0, YF, X1, YB, 20), Z0, Z0 + H * 0.5); a.poly(rr(X0, YF, X1, YB, 20));
    prismX(a, [[YF, Z0 + H * 0.5], [YB, Z0 + H * 0.5], [YB, Z0 + H * 0.64], [YF, Z0 + H * 0.56]], X0 + 3, X1 - 3);
    const sx = X0 + W * 0.2, sy = cy; a.cyl(sx, sy, Z0 + H * 0.58, Z1 - 24, 7, 10); a.ell(sx, sy, Z1 - 22, 22, 22, 22); a.circ(sx, sy, 22, 'EQUIP');
    a.cyl(sx, sy, Z0 + H * 0.6, Z0 + H * 0.62, 38, 24);
    const bx = X0 + W * 0.46; for (let i = 0; i < v.btn; i++) { const c = i % (v.btn / 2), r = m.floor(i / (v.btn / 2)); const x = bx + c * ((W * 0.5) / (v.btn / 2)) + r * 12, y = cy + 14 - r * 34; a.cyl(x, y, Z0 + H * 0.58, Z0 + H * 0.66, 15, 14); a.circ(x, y, 15, 'EQUIP-DETAIL'); }
    for (let i = 0; i < 3; i++) a.box(X0 + W * 0.42 + i * 18, YB - 20, Z0 + H * 0.6, X0 + W * 0.42 + i * 18 + 12, YB - 10, Z0 + H * 0.64);
    a.log(`Added the angled box with an upper deck, a ball-top stick on a round gate, ${v.btn} push buttons and three menu buttons (plan and 3D).`);
    return;
  }
  a.ell(cx, cy, Z0 + H * 0.52, W * 0.31, D * 0.36, H * 0.4, 18, 10);
  for (const s of [-1, 1]) { a.ell(cx + s * W * 0.37, cy - D * 0.07, Z0 + H * 0.42, W * 0.12, D * 0.3, H * 0.4, 14, 8); a.ell(cx + s * W * 0.41, cy - D * 0.2, Z0 + H * 0.38, W * 0.09, D * 0.2, H * 0.36, 12, 8); }
  a.poly(rr(X0, YF + D * 0.15, X1, YB - D * 0.1, W * 0.18), 'EQUIP'); a.circ(cx - W * 0.2, cy + D * 0.06, W * 0.07, 'EQUIP-DETAIL'); a.circ(cx + W * 0.1, cy - D * 0.12, W * 0.07, 'EQUIP-DETAIL');
  for (const [x, y] of [[cx - W * 0.2, cy + D * 0.06], [cx + W * 0.1, cy - D * 0.12]]) { a.cyl(x, y, Z1 - H * 0.25, Z1 - H * 0.12, W * 0.04, 12); a.cyl(x, y, Z1 - H * 0.12, Z1 - H * 0.02, W * 0.032, 12); }
  const dx = cx - W * 0.1, dy = cy - D * 0.12; a.box(dx - W * 0.055, dy - D * 0.018, Z1 - H * 0.2, dx + W * 0.055, dy + D * 0.018, Z1 - H * 0.12); a.box(dx - D * 0.018, dy - W * 0.055, Z1 - H * 0.2, dx + D * 0.018, dy + W * 0.055, Z1 - H * 0.12);
  const fx = cx + W * 0.2, fy = cy + D * 0.06; for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) a.cyl(fx + ox * W * 0.05, fy + oy * D * 0.09, Z1 - H * 0.2, Z1 - H * 0.1, W * 0.025, 10);
  for (const s of [-1, 1]) { a.box(cx + s * W * 0.3 - W * 0.07, YB - D * 0.18, Z1 - H * 0.4, cx + s * W * 0.3 + W * 0.07, YB, Z1 - H * 0.12); a.box(cx + s * W * 0.3 - W * 0.06, YB - D * 0.08, Z1 - H * 0.12, cx + s * W * 0.3 + W * 0.06, YB, Z1); }
  for (let i = 0; i < 3; i++) a.cyl(cx - 12 + i * 12, cy + D * 0.2, Z1 - H * 0.22, Z1 - H * 0.16, 3, 8);
  if (v.cable) a.tube([[cx, YB - 2, Z0 + H * 0.55], [cx, YB - 1, Z0 + H * 0.55]], [3, 3], 6);
  if (v.paddles) for (const s of [-1, 1]) a.box(cx + s * W * 0.2 - 6, YB - 6, Z0 + 4, cx + s * W * 0.2 + 6, YB, Z0 + H * 0.4);
  a.log(`Added the shaped body with two grips, two capped sticks, a cross direction pad, four face buttons, ${v.paddles ? 'two rear paddles, ' : ''}shoulder buttons with triggers and three menu buttons (plan and 3D).`);
}

/** a flatbed scanner: body with glass window, hinged lid, optional document feeder on the lid */
function flatbed(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bh = H * (v.adf ? 0.34 : 0.55), lid = Z0 + bh;
  a.outline(); a.prism(rr(X0, YF, X1, YB, 12), Z0 + 4, lid); a.poly(rr(X0, YF, X1, YB, 12));
  a.box(X0 + W * 0.05, YF + D * 0.1, lid - 0.1, X1 - W * 0.05, YB - D * 0.1, lid + 0.01); a.rect(X0 + W * 0.05, YF + D * 0.1, X1 - W * 0.05, YB - D * 0.1, 'EQUIP-DETAIL');
  a.prism(rr(X0, YF + 1, X1, YB - 1, 12), lid + 0.5, Z1 - (v.adf ? H * 0.45 : 0));
  if (v.adf) { a.box(X0 + W * 0.06, YF + D * 0.35, Z1 - H * 0.45, X1 - W * 0.06, YB - D * 0.1, Z1); a.box(X0 + W * 0.1, YF + 6, Z1 - H * 0.3, X1 - W * 0.1, YF + D * 0.4, Z1 - H * 0.26); a.box(X0 + W * 0.1, YB - 3, Z1 - H * 0.45, X1 - W * 0.1, YB, Z1 - H * 0.2); }
  for (const x of [X0 + 24, X1 - 24]) { a.box(x - 14, YB - 14, lid - 6, x + 14, YB, lid + 10); a.xcyl(x - 14, x + 14, YB - 7, lid + 2, 4, 8); }
  ports(a, X0 + W * 0.3, X1 - W * 0.3, Z0 + 8, Z0 + 18, YF - 0.5, 4, 4);
  for (let i = 0; i < 4; i++) a.box(X0 + W * 0.08 + i * 18, YF - 0.5, Z0 + bh * 0.4, X0 + W * 0.08 + i * 18 + 12, YF + 1.5, Z0 + bh * 0.4 + 8);
  for (const x of [X0 + 18, X1 - 18]) for (const y of [YF + 18, YB - 18]) a.cyl(x, y, Z0, Z0 + 4, 6, 8);
  a.log(`Added the body with a glass window, front buttons and ports, a hinged lid with two hinges${v.adf ? ' and a sheet feeder with an input tray and an output slot' : ''}, and four feet (plan and 3D).`);
}

/** a floor-standing multifunction copier: scanner head with feeder, tilted control panel, paper drawers, bypass tray, casters */
function copier(a, v) {
  const { X0, X1, YB, Z0, Z1, cx, cy, W, D, H } = a, YF = a.YF + 22, dr = v.drawers, fz = 20, bodyZ = Z1 - H * 0.2, fw = v.fin ? W * 0.28 : 0, mx1 = X1 - fw;
  a.rect(X0, a.YF, X1, YB);
  a.prism(rr(X0, YF, mx1, YB, 10), Z0 + fz, bodyZ); a.poly(rr(X0, YF, mx1, YB, 10));
  for (const x of [X0 + 40, mx1 - 40]) for (const y of [YF + 40, YB - 40]) a.caster(x, y, fz + 4);
  const dh = (bodyZ - Z0 - fz - 90) / dr;
  for (let i = 0; i < dr; i++) { const z0 = Z0 + fz + 8 + i * dh; a.box(X0 + 14, YF - 4, z0, mx1 - 14, YF, z0 + dh - 6); a.box(cx - W * 0.1 - fw / 2, YF - 12, z0 + dh * 0.55, cx + W * 0.1 - fw / 2, YF - 4, z0 + dh * 0.55 + 12); }
  a.box(X0 + 20, YF - 3, bodyZ - 70, mx1 - 20, YF + 0, bodyZ - 14);
  a.box(mx1 - 60, YF - 20, bodyZ - 120, mx1 - 16, YF - 4, bodyZ - 100); // bypass tray (folded)
  a.prism(rr(X0 + 10, YF, mx1 - 10, YB - 10, 8), bodyZ, bodyZ + H * 0.07);
  const sz = bodyZ + H * 0.07; a.box(X0 + 20, YF + 40, sz, mx1 - 20, YB - 40, sz + H * 0.05); a.rect(X0 + 20, YF + 40, mx1 - 20, YB - 40, 'EQUIP-DETAIL');
  a.box(X0 + 10, YB - 120, sz + H * 0.05, mx1 - 10, YB - 8, Z1);   // feeder
  a.box(X0 + 30, YB - 280, sz + H * 0.05, X0 + W * 0.45, YB - 120, sz + H * 0.05 + 28);
  prismX(a, [[YF + 10, bodyZ - 12], [YF + 130, bodyZ - 12], [YF + 130, bodyZ + 24], [YF + 10, bodyZ + 70]], mx1 - 220, mx1 - 20);
  a.box(mx1 - 200, YF + 5, bodyZ + 24, mx1 - 40, YF + 80, bodyZ + 40);
  if (v.fin) { a.box(mx1 + 6, YF + 20, Z0 + fz, X1, YB - 20, Z0 + fz + (bodyZ - Z0) * 0.9); a.box(mx1 + 6, YF + 4, Z0 + fz + (bodyZ - Z0) * 0.5, X1, YF + 20, Z0 + fz + (bodyZ - Z0) * 0.56); a.box(mx1 + 6, YF + 4, Z0 + fz + (bodyZ - Z0) * 0.72, X1, YF + 20, Z0 + fz + (bodyZ - Z0) * 0.78); for (const x of [mx1 + 40, X1 - 30]) a.caster(x, YF + 60, fz + 4); }
  a.log(`Added the cabinet with ${dr} paper drawers with pulls, a folded bypass tray, a scan glass under a hinged sheet feeder, a tilted control panel${v.fin ? ' and a side finisher with two output trays' : ''} on casters (plan and 3D).`);
}

/** an external optical drive: slim portable, desktop half-height, with the tray out or on a stand */
function optical(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bd = YB - (v.tray ? D * 0.28 : 0), bz0 = Z0 + (v.stand ? 14 : 0), by0 = YF + (v.tray ? D * 0.28 : 0);
  a.outline();
  if (v.stand) { a.prism(rr(X0 + W * 0.1, YF, X1 - W * 0.1, YB, 14), Z0, Z0 + 14); a.box(X0 + W * 0.2, YF + 10, Z0 + 14, X1 - W * 0.2, YF + 24, Z0 + 20); }
  a.prism(rr(X0, by0, X1, YB, 8), bz0, Z1); a.poly(rr(X0, by0, X1, YB, 8), 'EQUIP');
  if (v.tray) { a.prism(rr(X0 + W * 0.04, YF, X1 - W * 0.04, by0 + 4, 4), bz0 + H * 0.3, bz0 + H * 0.3 + H * 0.12); a.cyl(cx, YF + (by0 - YF) * 0.55, bz0 + H * 0.3 + H * 0.12, bz0 + H * 0.3 + H * 0.12 + 1.2, (by0 - YF) * 0.45, 24); a.circ(cx, YF + (by0 - YF) * 0.55, (by0 - YF) * 0.45, 'EQUIP-DETAIL'); a.box(cx - W * 0.2, by0 - 2, bz0 + H * 0.34, cx + W * 0.2, by0, bz0 + H * 0.38); }
  else { a.box(X0 + W * 0.06, by0 - 0.8, bz0 + H * 0.5, X1 - W * 0.06, by0 + 2, bz0 + H * 0.58); a.box(X1 - W * 0.22, by0 - 0.8, bz0 + H * 0.2, X1 - W * 0.14, by0 + 2, bz0 + H * 0.34); led(a, X1 - W * 0.1, bz0 + H * 0.27, by0 - 0.8, 1.6); a.ycyl(by0 - 0.6, by0 + 1, X0 + W * 0.08, bz0 + H * 0.28, 1.2, 6); }
  a.box(cx - 10, YB - 3, bz0 + H * 0.3, cx + 10, YB, bz0 + H * 0.5); a.tube([[cx, YB - 1, bz0 + H * 0.4], [cx + 40, YB - 0.5, bz0 + H * 0.4]], [2.2, 2.2], 6);
  for (const x of [X0 + 12, X1 - 12]) for (const y of [by0 + 12, YB - 12]) if (!v.stand) a.cyl(x, y, Z0, Z0 + 2, 4, 6);
  a.log(`Added the ${v.stand ? 'stand and ' : ''}body with ${v.tray ? 'the disc tray pulled out and a disc on it' : 'a closed tray front with eject button and status light'}, a pin-hole release and a rear port with cable (plan and 3D).`);
}

/** a desktop USB hub: low body with a row of ports (two rows when large), status lights, feet, cable or power jack */
function usbhub(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, rows = v.rows || 1, per = v.n / rows;
  a.outline(); a.prism(rr(X0, YF, X1, YB, 8), Z0 + 2, Z1); a.poly(rr(X0, YF, X1, YB, 8));
  for (const x of [X0 + 14, X1 - 14]) for (const y of [YF + 10, YB - 10]) a.cyl(x, y, Z0, Z0 + 2, 5, 6);
  const pw = (W - 24) / per;
  for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) { const x0 = X0 + 12 + i * pw, z0 = Z0 + 2 + (Z1 - Z0 - 2) * (rows === 1 ? 0.28 : 0.12 + r * 0.46); a.box(x0 + 2, YF - 0.6, z0, x0 + pw - 2, YF + 2, z0 + (Z1 - Z0 - 2) * (rows === 1 ? 0.44 : 0.3)); a.box(x0 + 4, YF + 2, z0 + 2, x0 + pw - 4, YF + 5, z0 + 5); led(a, x0 + pw / 2, z0 + (Z1 - Z0 - 2) * (rows === 1 ? 0.62 : 0.4), YF - 0.4, 1.2); }
  a.box(X0 + 6, YB - 1, Z0 + 6, X0 + 24, YB, Z1 - 6); a.tube([[X1 - 20, YB - 6, Z0 + (Z1 - Z0) * 0.5], [X1 - 20, YB, Z0 + (Z1 - Z0) * 0.5]], [2.6, 2.6], 6);
  if (v.power) a.cyl(X1 - 18, YB - 1, Z0 + 5, Z0 + 5, 0.01, 3);
  a.log(`Added the low body with ${v.n} USB ports${rows > 1 ? ' in two rows' : ''}, a status light each, four feet and a rear cable lead${v.power ? ' with a power inlet' : ''} (plan and 3D).`);
}

/** a graphics card on edge, as it stands in a tower: PCB, shroud with fans, heatsink end, backplate, I/O bracket, power sockets, slot edge */
function gpu(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, br = 12, th = D, nf = v.fans;
  a.outline();
  a.box(X0, YB - 5, Z0 + 14, X0 + 2, YB - 0, Z1);            // bracket
  a.box(X0, YF + 6, Z0 + 14, X0 + 2.5, YB - 5, Z1 - 4);
  ports(a, X0, X0 + 2.5, Z0 + 20, Z1 - 18, YB - 5, 1, 0);
  for (let i = 0; i < v.out; i++) a.box(X0 - 0, YB - 3 - ((i + 1) * (th * 0.2)), Z1 - 40 - i * 20, X0 + 2.5, YB - 3 - (i * (th * 0.2)) - 3, Z1 - 24 - i * 20);
  a.box(X0 + 2, YB - 3, Z0 + 14, X1 - 2, YB, Z1);            // backplate / PCB side
  a.box(X0 + 2, YB - 6, Z0 + 14, X1 - 2, YB - 3, Z1 - 24); a.box(X0 + W * 0.22, YB - 6, Z0, X0 + W * 0.58, YB - 3, Z0 + 14);    // PCB + slot edge
  const sz0 = Z0 + 14, sz1 = Z1;
  a.prism(rr(X0 + 8, YF + 0 + 2, X1 - 2, YB - 6, 8), sz0, sz1 - 6); a.poly(rr(X0 + 8, YF + 2, X1 - 2, YB - 6, 8));
  if (v.blower) { a.ycyl(YF + 0, YF + 4, X0 + W * 0.3, (sz0 + sz1) / 2, (sz1 - sz0) * 0.38, 24); a.ycyl(YF, YF + 5, X0 + W * 0.3, (sz0 + sz1) / 2, (sz1 - sz0) * 0.16, 12); for (let k = 0; k < 10; k++) a.box(X0 + W * 0.3 - 1, YF, (sz0 + sz1) / 2 + (sz1 - sz0) * 0.14, X0 + W * 0.3 + 1, YF + 5, (sz0 + sz1) / 2 + (sz1 - sz0) * 0.36); ribs(a, X0 + W * 0.52, sz0 + 6, X1 - 6, sz1 - 12, YF, 22, false, 2.4, 2.5); }
  else for (let i = 0; i < nf; i++) { const r = (sz1 - sz0 - 12) * 0.44, x0 = X0 + 14 + r, x1 = X1 - 10 - r, x = nf === 1 ? (x0 + x1) / 2 : x0 + i * (x1 - x0) / (nf - 1); a.ycyl(YF, YF + 5, x, (sz0 + sz1 - 6) / 2, r * 1.04, 24); fan(a, x, (sz0 + sz1 - 6) / 2, r * 0.92, YF + 4, YF + 8.4); a.circ(x, 0, 0.01, 'EQUIP-DETAIL'); }
  a.box(X1 - 40, YB - 8, Z1 - 4, X1 - 8, YB - 2, Z1 + 0); for (let i = 0; i < v.pwr; i++) a.box(X1 - 60 - i * 36, YF + 12, Z1 - 6, X1 - 24 - i * 36, YB - 12, Z1);
  a.log(`Added the card on edge with an I/O bracket with ${v.out} display outputs, ${v.blower ? 'a blower fan and a finned end' : `a shroud with ${nf} axial fan${nf > 1 ? 's' : ''}`}, a backplate, the slot edge connector and ${v.pwr} top power socket${v.pwr > 1 ? 's' : ''} (plan and 3D).`);
}

/** a tower CPU cooler: base block, heatpipes, fin stack, and one or two fans on the front */
function cooler(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (v.low) {
    a.box(cx - 36, cy - 36, Z0, cx + 36, cy + 36, Z0 + 12);
    for (let i = 0; i < 4; i++) a.tube([[cx - 27 + i * 18, cy, Z0 + 12], [cx - 27 + i * 18, cy, Z0 + 20], [cx - 27 + i * 18, cy - 24, Z0 + 26]], [3, 3, 3], 6);
    const zf = Z1 - 12; a.box(X0 + 2, YF + 2, Z0 + 20, X1 - 2, YB - 2, zf);
    for (let k = 0; k < 6; k++) a.box(X0 + 1, YF + 1, Z0 + 20 + k * ((zf - Z0 - 20) / 6), X1 - 1, YB - 1, Z0 + 20 + k * ((zf - Z0 - 20) / 6) + 1.2);
    const r = m.min(W, D) * 0.45; a.cyl(cx, cy, zf, Z1, r, 24); a.cyl(cx, cy, Z1 - 1, Z1, r * 0.25, 10); for (let k = 0; k < 7; k++) { const an = k * 2 * m.PI / 7; a.box(cx + r * 0.6 * m.cos(an) - 3, cy + r * 0.6 * m.sin(an) - 3, Z1 - 0.8, cx + r * 0.6 * m.cos(an) + 3, cy + r * 0.6 * m.sin(an) + 3, Z1); }
    a.circ(cx, cy, r, 'EQUIP-DETAIL');
    a.log('Added the base block, heatpipes bent to the side, a flat fin stack and a top-blowing fan (plan and 3D).'); return;
  }
  const ft = 25, fr = v.fr, zt = Z1 - 2, zb = Z0 + 18, zc = (zb + zt) / 2;
  a.box(cx - 36, cy - 30, Z0, cx + 36, cy + 30, Z0 + 8);
  const y0 = YF + ft, y1 = YB - (v.fans > 1 ? ft : 0), nt = v.twin ? 2 : 1, tl = (y1 - y0 - (v.twin ? 10 : 0)) / nt;
  for (let t = 0; t < nt; t++) {
    const ya = y0 + t * (tl + 10), yb = ya + tl;
    for (let i = 0; i < 4; i++) a.cyl(cx - 27 + i * 18, (ya + yb) / 2, Z0 + 8, zb, 3.6, 6);
    const n = m.floor((zt - zb) / 3.6);
    for (let k = 0; k < n; k += 2) a.box(X0 + 3, ya, zb + k * 3.6, X1 - 3, yb, zb + k * 3.6 + 2);
    a.box(X0 + 3, ya, zb, X1 - 3, yb, zb + 3); a.box(X0 + 3, ya, zt - 3, X1 - 3, yb, zt);
    for (let i = 0; i < 4; i++) a.box(cx - 27 + i * 18 - 2, ya + 2, zb, cx - 27 + i * 18 + 2, yb - 2, zt);
  }
  a.box(X0 + 1, YF + 5, zb, X1 - 1, YF + ft, zt); a.ycyl(YF, YF + 5, cx, zc, fr, 24); fan(a, cx, zc, fr * 0.92, YF + 4, YF + 6);
  if (v.fans > 1) { a.box(X0 + 1, YB - ft, zb, X1 - 1, YB - 5, zt); a.ycyl(YB - 5, YB, cx, zc, fr, 24); fan(a, cx, zc, fr * 0.92, YB - 6, YB - 4); }
  a.rect(X0 + 3, y0, X1 - 3, y1, 'EQUIP-DETAIL');
  a.log(`Added the copper base block with ${v.twin ? 'two' : 'one'} fin stack${v.twin ? 's' : ''} on heatpipes, ${v.fans} ${v.fr * 2} mm fan${v.fans > 1 ? 's' : ''} clipped to the stack and the mounting bar (plan and 3D).`);
}

/** a motherboard standing on edge on a plinth: socket, memory slots, expansion slots, power sockets, heatsinks, I/O block, battery */
function mobo(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bx0 = X0, bx1 = X1, bz0 = Z0 + 20, bz1 = Z1, by = YB - 4, sh = bz1 - bz0, sw = bx1 - bx0;
  a.outline();
  a.prism(rr(X0 + sw * 0.1, YF + D * 0.2, X1 - sw * 0.1, YB, 6), Z0, Z0 + 20); plate(a, bx0, bz0, bx1, bz1, by, YB, 4);
  const pt = (fx, fz) => [bx0 + sw * fx, bz0 + sh * fz];
  let [sx, sz] = pt(0.45, 0.62); const sd = sh * 0.17;
  a.box(sx - sd / 2, YF + D * 0.5, sz - sd / 2, sx + sd / 2, by, sz + sd / 2); a.box(sx - sd / 2 + 4, YF + D * 0.35, sz - sd / 2 + 4, sx + sd / 2 - 4, YF + D * 0.5, sz + sd / 2 - 4);
  for (let i = 0; i < v.dimm; i++) { const [dx] = pt(0.64, 0); a.box(dx + i * 11, YF + D * 0.55, bz0 + sh * 0.5, dx + i * 11 + 6, by, bz1 - sh * 0.06); a.box(dx + i * 11 - 1, YF + D * 0.2, bz0 + sh * 0.5 - 8, dx + i * 11 + 7, YF + D * 0.55, bz0 + sh * 0.5); void sz; }
  for (let i = 0; i < v.pcie; i++) { const [ex, ez] = pt(0.08, 0.04 + i * 0.13); void ex; a.box(bx0 + sw * 0.12, YF + D * 0.7, bz0 + sh * (0.04 + i * 0.125), bx0 + sw * 0.62, by, bz0 + sh * (0.04 + i * 0.125) + 6 + (i % 3 === 0 ? 3 : 0)); void ez; }
  a.box(bx0 - 0, YF + D * 0.4, bz1 - sh * 0.6, bx0 + sw * 0.1, by, bz1 - sh * 0.1); a.box(bx0 + 4, YF + D * 0.3, bz1 - sh * 0.58, bx0 + sw * 0.08, YF + D * 0.4, bz1 - sh * 0.12);
  a.box(bx0 + sw * 0.1, YF + D * 0.45, bz1 - sh * 0.09, bx0 + sw * 0.35, by, bz1 - 4); for (let i = 0; i < 6; i++) a.box(bx0 + sw * 0.1 + 2 + i * (sw * 0.025), YF + D * 0.3, bz1 - sh * 0.09, bx0 + sw * 0.1 + 2 + i * (sw * 0.025) + 3, YF + D * 0.45, bz1 - 6);
  a.box(bx1 - sw * 0.07, YF + D * 0.55, bz0 + sh * 0.55, bx1 - 4, by, bz1 - sh * 0.12); a.box(bx1 - sw * 0.07, YF + D * 0.5, bz0 + sh * 0.2, bx1 - 4, by, bz0 + sh * 0.35);
  a.box(bx0 + sw * 0.7, YF + D * 0.5, bz0 + sh * 0.06, bx0 + sw * 0.8, by, bz0 + sh * 0.22); a.box(bx0 + sw * 0.7, YF + D * 0.45, bz0 + sh * 0.3, bx0 + sw * 0.8, by, bz0 + sh * 0.34); a.cyl(bx0 + sw * 0.5, by - 0, bz0 + sh * 0.35, bz0 + sh * 0.35, 0.01, 3); a.ycyl(YF + D * 0.7, by, bx0 + sw * 0.57, bz0 + sh * 0.3, 8, 12);
  for (const [fx, fz] of [[0.05, 0.3], [0.95, 0.3], [0.05, 0.95], [0.95, 0.95], [0.5, 0.3]]) { const [px, pz] = pt(fx, fz); a.ycyl(YF + D * 0.82, YB, px, pz, 3, 6); }
  a.box(bx0, YF + D * 0.5, bz0 + sh * 0.22, bx0 + sw * 0.14, by, bz0 + sh * 0.46);
  a.line(bx0, YB, bx1, YB, 'EQUIP');
  a.log(`Added the board on a plinth with a socket under a bracket, ${v.dimm} memory slots, ${v.pcie} expansion slots, finned power-stage and chipset heatsinks, power sockets, an I/O port block, a battery cell and standoff screws (plan and 3D).`);
}

/** an ATX-family power supply: box with a fan grille, rear switch and inlet, and a bundle of modular sockets */
function psu(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline(); a.prism(rr(X0, YF + 3, X1, YB, 5), Z0, Z1); a.poly(rr(X0, YF, X1, YB, 5));
  const fr = m.min(W, H) * 0.42;
  a.ycyl(YF, YF + 3, cx, (Z0 + Z1) / 2, fr * 1.04, 28); fan(a, cx, (Z0 + Z1) / 2, fr, YF + 2, YF + 3);
  for (let k = 1; k <= 3; k++) a.ycyl(YF - 0.6, YF + 0.8, cx, (Z0 + Z1) / 2, fr * (k / 3.4), 24);
  a.box(X0 + 6, YB - 3, Z0 + H * 0.16, X0 + W * 0.28, YB, Z0 + H * 0.4); a.box(X0 + W * 0.34, YB - 3, Z0 + H * 0.2, X0 + W * 0.42, YB, Z0 + H * 0.34);
  if (v.modular) { for (let i = 0; i < 6; i++) a.box(X0 + W * 0.5 + (i % 3) * (W * 0.16), YB - 3, Z0 + H * (i < 3 ? 0.58 : 0.2), X0 + W * 0.5 + (i % 3) * (W * 0.16) + W * 0.13, YB, Z0 + H * (i < 3 ? 0.84 : 0.46)); }
  else { a.tube([[cx + W * 0.2, YB, Z0 + H * 0.5], [cx + W * 0.2, YB + 0, Z0 + H * 0.5]], [10, 10], 8); a.box(X0 + W * 0.52, YB - 3, Z0 + H * 0.2, X1 - 12, YB, Z0 + H * 0.8); }
  a.box(X0 + 4, YF + 8, Z1 - 2, X1 - 4, YB - 8, Z1); a.box(X0 + 8, YF + D * 0.35, Z1 - 0.2, X1 - 8, YF + D * 0.65, Z1);
  a.log(`Added the housing with a round fan grille at the front, a rear mains inlet and switch, ${v.modular ? 'six modular cable sockets' : 'a fixed cable exit'}, and a rating label recess (plan and 3D).`);
}

/** a projector: body with a lens barrel, focus ring, vents, top buttons, feet; or ceiling-mounted with pole */
function projector(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, fz = v.ceil ? 0 : 6, top = v.ceil ? Z1 - 40 : Z1, bz0 = v.ceil ? Z0 + 120 : Z0 + fz;
  a.outline();
  if (v.ceil) { slab(a, cx - 90, cy - 90, cx + 90, cy + 90, Z1 - 12, Z1, 12); a.cyl(cx, cy, Z0 + 150, Z1 - 12, 14, 12); a.box(cx - 130, cy - 80, Z0 + 150 - 14, cx + 130, cy + 80, Z0 + 150); }
  a.prism(rr(X0, YF + 0, X1, YB, 16), bz0 + (v.ceil ? 0 : 0), v.ceil ? Z0 + 150 - 14 : top); a.poly(rr(X0, YF, X1, YB, 16));
  const zt = v.ceil ? Z0 + 136 : top, lz = bz0 + (zt - bz0) * 0.5, lr = m.min(zt - bz0, W) * 0.3, lx = cx + (v.off ? W * 0.18 : 0);
  a.ycyl(YF - 0, YF + 0, lx, lz, 0.01, 3); a.add(tube2([[lx, YF + D * 0.1, lz], [lx, YF, lz]], [lr * 1.1, lr]));
  a.ycyl(YF - 0.5, YF + 0.01, lx, lz, lr * 0.75, 20);
  a.ycyl(YF + 2, YF + 6, lx, lz, lr * 1.12, 22); a.circ(lx, YF + 2, lr, 'EQUIP-DETAIL');
  ribs(a, X0 + 8, bz0 + 8, X0 + W * 0.28, zt - 8, YF - 0, 6, true, 2.6, 0.01); for (let i = 0; i < 7; i++) a.box(X1 - W * 0.26, YF + 4 + i * 0.0, bz0 + 8 + i * ((zt - bz0 - 16) / 7), X1 - 6, YF + 1.2, bz0 + 8 + i * ((zt - bz0 - 16) / 7) + 3);
  for (let i = 0; i < 4; i++) a.box(X0 + W * 0.1 + i * 20, YB - D * 0.4, zt - 0.4, X0 + W * 0.1 + i * 20 + 12, YB - D * 0.4 + 10, zt + 0.0);
  a.box(X1 - W * 0.26, YB - D * 0.35, zt - 1, X1 - 8, YB - D * 0.15, zt);
  if (!v.ceil) for (const x of [X0 + 20, X1 - 20]) for (const y of [YF + 20, YB - 20]) a.cyl(x, y, Z0, Z0 + fz, 6, 8);
  a.box(X0 + 10, YB - 1.2, bz0 + 8, X1 - 10, YB, zt - 8); ports(a, X0 + W * 0.2, X1 - W * 0.2, bz0 + 12, bz0 + 22, YB - 3, 6, 3);
  a.log(`Added the rounded body with a lens barrel and focus ring${v.off ? ' set off-centre' : ''}, front and side vents, top buttons, rear ports and ${v.ceil ? 'a ceiling plate with a drop pole and a bracket' : 'four feet'} (plan and 3D).`);
}

// ------------------------------------------------------------------------------------------ servers
/** a multi-node chassis: sleds of drive bays across the front, ears and a power-and-lights block */
function nodechassis(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, v.u), cw = X1 - X0 - 2 * ear, cx0 = X0 + ear;
  a.outline(); a.box(cx0, YF + 3, Z0 + 1, X1 - ear, YB - 28, Z1 - 1);
  const n = v.nodes, nw = cw / n;
  for (let i = 0; i < n; i++) { const x0 = cx0 + i * nw + 2; a.box(x0, YF, Z0 + 3, x0 + nw - 4, YF + 3, Z1 - 3); const rows = v.rows, cols = v.cols; const bw = (nw - 14) / cols, bh = (Z1 - Z0 - 14) / rows; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { a.box(x0 + 5 + c * bw + 1, YF - 1.2, Z0 + 5 + r * bh + 1, x0 + 5 + (c + 1) * bw - 1, YF + 1.2, Z0 + 5 + (r + 1) * bh - 1); a.box(x0 + 5 + c * bw + bw * 0.2, YF - 1.8, Z0 + 5 + r * bh + bh * 0.4, x0 + 5 + c * bw + bw * 0.8, YF - 0.8, Z0 + 5 + r * bh + bh * 0.5); } a.box(x0 + nw - 18, YF - 2, Z1 - 12, x0 + nw - 8, YF + 1, Z1 - 5); led(a, x0 + 5, Z1 - 8, YF - 1, 1.4); a.rect(x0, YF, x0 + nw - 4, YB - 28, 'EQUIP-DETAIL'); }
  a.box(cx0 + 4, YB - 28, Z0 + 4, cx0 + cw * 0.24, YB, Z1 - 4); a.box(X1 - ear - cw * 0.24, YB - 28, Z0 + 4, X1 - ear - 4, YB, Z1 - 4);
  for (let i = 0; i < n; i++) { const x0 = cx0 + cw * 0.26 + i * ((cw * 0.5) / n); a.box(x0 + 2, YB - 6, Z0 + 5, x0 + (cw * 0.5) / n - 2, YB, Z1 - 5); ports(a, x0 + 4, x0 + (cw * 0.5) / n - 4, Z0 + 8, Z0 + 16, YB - 8, 2, 4); }
  a.log(`Added the ${v.u}U chassis with ${n} node sleds each carrying ${v.rows * v.cols} hot-swap disk trays with latches and lights, two rear power supplies, rear node panels with ports and rack ears (plan and 3D).`);
}

/** a rack battery module: heavy chassis with handles, a display, status lights and rear terminals */
function battmod(a, v) {
  const { X0, X1, YB, Z0, Z1, cx, W, D, H } = a, YF = a.YF + 16, ear = ears(a, v.u, a.YF + 14);
  a.rect(X0, a.YF, X1, YB); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1);
  a.box(X0 + ear + 14, YF, Z0 + 4, X1 - ear - 14, YF + 3, Z1 - 4);
  for (const s of [-1, 1]) { const x = cx + s * (X1 - X0 - 2 * ear) * 0.38; a.tube([[x - 28, YF + 3, Z0 + (Z1 - Z0) * 0.5], [x - 28, YF - 14, Z0 + (Z1 - Z0) * 0.5], [x + 28, YF - 14, Z0 + (Z1 - Z0) * 0.5], [x + 28, YF + 3, Z0 + (Z1 - Z0) * 0.5]], [5, 5, 5, 5], 8); }
  a.box(cx - 40, YF - 1, Z1 - (Z1 - Z0) * 0.55, cx + 40, YF + 3, Z1 - (Z1 - Z0) * 0.25); a.box(cx - 36, YF - 1.6, Z1 - (Z1 - Z0) * 0.5, cx + 36, YF, Z1 - (Z1 - Z0) * 0.3);
  for (let i = 0; i < 4; i++) led(a, cx - 60 + i * 12, Z0 + (Z1 - Z0) * 0.78, YF - 0.4, 1.6);
  ribs(a, X0 + ear + 20, Z0 + 6, X0 + ear + 100, Z1 - 6, YB - 1, 3, false, 3, 1); a.box(X1 - ear - 90, YB - 6, Z0 + 8, X1 - ear - 14, YB, Z1 - 8);
  a.cyl(X1 - ear - 70, YB - 6, Z0 + (Z1 - Z0) * 0.5 - 8, Z0 + (Z1 - Z0) * 0.5 - 8, 0.01, 3); a.ycyl(YB - 10, YB - 6, X1 - ear - 60, Z0 + (Z1 - Z0) * 0.5, 7, 10); a.ycyl(YB - 10, YB - 6, X1 - ear - 36, Z0 + (Z1 - Z0) * 0.5, 7, 10);
  a.log(`Added the ${v.u}U chassis with two carry handles, a status display with lights, a rear terminal block, vent slots and rack ears (plan and 3D).`);
}

/** a vertical (0U) rack power distribution unit: long body with outlets, breakers, a display and a power cord */
function vpdu(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline(); a.prism(rr(X0, YF, X1, YB, 6), Z0 + 30, Z1); a.poly(rr(X0, YF, X1, YB, 6));
  a.box(cx - 12, YB - 22, Z0, cx + 12, YB - 8, Z0 + 30); a.tube([[cx, YB - 15, Z0 + 28], [cx, YB - 15, Z0 + 12]], [8, 8], 8);
  const n = v.n, c13 = n - v.c19, zs0 = Z0 + 140, zs1 = Z1 - 80 - (v.disp ? 50 : 0), step = (zs1 - zs0) / n;
  for (let i = 0; i < n; i++) { const big = i >= c13, z = zs0 + step * (i + 0.5), w = big ? 24 : 18, h = big ? 18 : 13; a.box(cx - w / 2, YF - 0.8, z - h / 2, cx + w / 2, YF + 2, z + h / 2); if (i % 3 === 2) a.box(cx - 5, YF - 0.2, z + step * 0.5 - 2, cx + 5, YF + 2, z + step * 0.5 + 2); }
  for (let k = 0; k < v.br; k++) a.box(cx - 8, YF - 1.4, Z0 + 50 + k * 28, cx + 8, YF + 2, Z0 + 50 + k * 28 + 18);
  if (v.disp) { a.box(cx - 14, YF - 1, Z1 - 70, cx + 14, YF + 3, Z1 - 20); a.box(cx - 11, YF - 1.8, Z1 - 64, cx + 11, YF - 0.2, Z1 - 40); }
  for (const z of [Z0 + 80, Z1 - 80]) a.cyl(cx + W * 0.0, YB, z, z + 0, 0.01, 3);
  for (const z of [Z0 + 90, (Z0 + Z1) / 2, Z1 - 90]) a.box(cx - 8, YB, z - 6, cx + 8, YB, z + 6);
  a.log(`Added the long body with ${n} outlets (${c13} small and ${v.c19} large sockets), ${v.br} breaker switches${v.disp ? ', a current display' : ''}, mounting buttons and a power cord from the bottom (plan and 3D).`);
}

/** a rack console drawer: 1U tray; closed or open with the keyboard out and the screen raised */
function kvmdrawer(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, 1), bz1 = Z0 + uh(1);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, bz1 - 1);
  a.box(X0 + ear + 20, YF, Z0 + 4, X1 - ear - 20, YF + 3, bz1 - 4); a.box(cx - 30, YF - 6, Z0 + 12, cx + 30, YF, Z0 + 22);
  if (v.open) {
    a.box(X0 + ear + 16, YF, Z0 + 2, X1 - ear - 16, YF + 3, bz1 - 6);
    const kw = X1 - X0 - 2 * ear - 60; a.box(X0 + ear + 30, YF + 30, bz1 - 5, X0 + ear + 30 + kw, YF + 300, bz1 - 1);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 22; c++) a.box(X0 + ear + 36 + c * (kw - 12) / 22, YF + 36 + r * 28, bz1 - 1, X0 + ear + 36 + (c + 0.85) * (kw - 12) / 22, YF + 36 + r * 28 + 22, bz1 + 2);
    plate(a, X0 + ear + 10, bz1 + 4, X1 - ear - 10, Z1, YB - 230, YB - 214, 10); plate(a, X0 + ear + 22, bz1 + 16, X1 - ear - 22, Z1 - 12, YB - 232, YB - 230, 4);
    a.box(cx - 50, YB - 240, bz1 - 2, cx + 50, YB - 214, bz1 + 4);
  } else { a.box(X0 + ear + 6, YF + 3, Z0 + 3, X1 - ear - 6, YF + 6, bz1 - 3); }
  a.box(X1 - ear - 80, YB - 3, Z0 + 5, X1 - ear - 10, YB, bz1 - 5);
  a.log(`Added the 1U chassis with a pull handle, ${v.open ? 'the drawer slid out with a keyboard and trackpad strip and the flat screen raised on its hinge' : 'a closed drawer front'}, rear connectors and rack ears (plan and 3D).`);
}

/** overhead cable ladder: two side rails with flanges and evenly spaced rungs */
function ladder(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, rw = 28, n = m.floor(D / 305);
  a.outline('EQUIP-DETAIL');
  for (const [x0, x1] of [[X0, X0 + rw * 0.35], [X1 - rw * 0.35, X1]]) { a.box(x0, YF, Z0, x1, YB, Z0 + 2.6 * 2); a.box(x0, YF, Z0, x1, YB, Z1); a.box(x0 - 0, YF, Z1 - 4, x0 < cx ? X0 + rw : x1, YB, Z1); a.box(x0 < cx ? X0 : X1 - rw, YF, Z1 - 4, x0 < cx ? X0 + rw : X1, YB, Z1); }
  for (let i = 0; i <= n; i++) { const y = YF + 20 + i * ((D - 40) / n); a.box(X0 + rw * 0.35, y - 12, Z1 - 20, X1 - rw * 0.35, y + 12, Z1 - 10); a.line(X0, y, X1, y, 'EQUIP-DETAIL'); }
  for (let i = 0; i < 2; i++) { const y = YF + D * (0.25 + i * 0.5); a.box(X0, y - 6, Z0, X0 + 3, y + 6, Z1 - 20); a.box(X1 - 3, y - 6, Z0, X1, y + 6, Z1 - 20); }
  a.log(`Added two side rails with top and bottom flanges, ${n + 1} rungs about 12 in apart and splice plate bolts (plan and 3D).`);
}

/** a floor-standing precision cooling unit: front doors, display, grille top, base plinth, side service panel */
function crah(a, v) {
  const { X0, X1, YB, Z0, Z1, cx, W, D, H } = a, YF = a.YF + 12, pl = 18;
  a.rect(X0, a.YF, X1, YB); a.box(X0 + 4, YF + 4, Z0 + pl, X1 - 4, YB, Z1); a.box(X0, YF + 4, Z0, X1, YB - 4, Z0 + pl);
  const n = v.doors, dw = (W - 40) / n;
  for (let i = 0; i < n; i++) { const x0 = X0 + 20 + i * dw; a.box(x0 + 2, YF, Z0 + pl + 8, x0 + dw - 2, YF + 4, Z1 - H * 0.22); a.box(x0 + dw - 18, YF - 8, Z0 + pl + H * 0.35, x0 + dw - 12, YF, Z0 + pl + H * 0.5); a.xcyl(x0 + 3, x0 + 3, YF + 2, Z0 + pl + 40, 3, 6); a.rect(x0, YF, x0 + dw, YF + 4, 'EQUIP-DETAIL'); }
  a.box(X0 + 20, YF, Z1 - H * 0.2, X1 - 20, YF + 3, Z1 - 10);
  a.box(cx - 70, YF - 2, Z1 - H * 0.17, cx + 70, YF + 3, Z1 - H * 0.07); a.box(cx - 60, YF - 3, Z1 - H * 0.155, cx + 60, YF - 1, Z1 - H * 0.085);
  for (let i = 0; i < 3; i++) led(a, X0 + 40 + i * 14, Z1 - H * 0.12, YF - 0.2, 2);
  ribs(a, X0 + 14, Z0 + pl - 14, X1 - 14, Z0 + pl - 3, YF - 0, 3, true, 3, 3);
  a.box(X0 + 8, YF + 40, Z1, X1 - 8, YB - 8, Z1); for (let i = 0; i < 10; i++) a.box(X0 + 12 + i * ((W - 24) / 10), YF + 20, Z1 - 4, X0 + 12 + i * ((W - 24) / 10) + (W - 24) / 10 - 4, YB - 20, Z1);
  a.box(X1 - 1, YF + 30, Z0 + pl + 20, X1, YB - 30, Z0 + H * 0.5); a.box(X0 + 20, YB - 3, Z0 + pl + 30, X0 + 100, YB, Z0 + pl + 150);
  a.log(`Added the plinth, ${n} hinged front doors with handles and a recessed display, a vented top grille, a lower air grille, a side service panel and rear connections (plan and 3D).`);
}

/** a gas suppression cylinder: tall steel cylinder with valve, gauge and discharge hose on a wall frame */
function cylgas(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, r = m.min(W, D) * 0.34, zb = Z0 + 40, zt = Z1 - 90;
  a.outline();
  a.box(X0, YB - 14, Z0, X1, YB, Z1 - 20); a.box(X0 + 6, cy - r - 12, Z0, X1 - 6, cy + r + 12, 26); a.prism(rr(cx - r * 1.35, cy - r * 1.35, cx + r * 1.35, cy + r * 1.35, 20), Z0, zb);
  a.add(tube2([[cx, cy, zb], [cx, cy, zt - r * 0.5], [cx, cy, zt]], [r, r, r * 0.55])); a.ell(cx, cy, zt - r * 0.5, r, r, r * 0.5, 18, 6);
  for (const z of [zb + (zt - zb) * 0.3, zb + (zt - zb) * 0.72]) { a.cyl(cx, cy, z, z + 8, r + 3, 20); a.box(cx - r - 6, YB - 14, z - 2, cx + r + 6, cy - r + 6, z + 10); }
  a.cyl(cx, cy, zt, zt + 22, 11, 10); a.box(cx - 36, cy - 14, zt + 22, cx + 36, cy + 14, zt + 54); a.cyl(cx - 30, cy, zt + 54, zt + 70, 10, 10);
  a.xcyl(cx + 36, cx + 70, cy, zt + 38, 8, 10); a.ycyl(cy + 14, cy + 22, cx + 10, zt + 38, 16, 18); a.circ(cx + 10, cy + 20, 16, 'EQUIP-DETAIL');
  a.tube([[cx + 70, cy, zt + 38], [cx + 90, cy, zt + 38], [cx + 90, cy, Z1 - 20]], [8, 8, 8], 8); a.tube([[cx - 30, cy, zt + 70], [cx - 30, cy, Z1 - 8]], [4, 4], 6);
  a.circ(cx, cy, r, 'EQUIP'); a.circ(cx, cy, r * 0.6, 'EQUIP-DETAIL');
  a.log('Added the base plate, a wall frame, a tall cylinder with a domed top, two clamp straps, a valve block with a gauge and a pull ring, and a discharge pipe (plan and 3D).');
}

/** a containerised data module: corrugated steel shell, end doors, roof coolers or end cooling bank, steps, corner castings */
function dcmodule(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, ch = Z1 - Z0 - (v.roof ? H * 0.12 : 0);
  const yb = v.bank ? YB - 100 : YB; a.outline(); a.box(X0, YF + 14, Z0 + 10, X1, yb, Z0 + ch);
  const nrib = m.floor(D / 60); for (const [xa, xb] of [[X0 - 0.01, X0 + 0], [X1, X1]]) void xa, xb;
  for (let i = 0; i < nrib; i++) { const y = YF + 8 + i * ((D - 40) / nrib); a.box(X0, y + 14, Z0 + 12, X0 + 6, y + 18 + 14, Z0 + ch - 4); a.box(X1 - 6, y + 14, Z0 + 12, X1, y + 18 + 14, Z0 + ch - 4); }
  a.box(X0, YF + 14, Z0, X1, yb, Z0 + 10); for (const x of [X0, X1 - 16]) for (const y of [YF + 14, yb - 16]) { a.box(x, y, Z0, x + 16, y + 16, Z0 + 16); a.box(x, y, Z0 + ch - 14, x + 16, y + 16, Z0 + ch); }
  a.box(X0 + 20, YF + 6, Z0 + 20, X1 - 20, YF + 14, Z0 + ch - 20); for (const x of [cx - W * 0.2, cx + W * 0.2]) a.box(x - 4, YF, Z0 + 40, x + 4, YF + 6, Z0 + ch - 40); a.box(cx - W * 0.45, YF + 2, Z0 + 20, cx - 1, YF + 8, Z0 + ch - 20);
  a.box(X1 - 1, YF + D * 0.4, Z0 + 20, X1, YF + D * 0.52, Z0 + ch * 0.8);
  if (v.roof) for (let i = 0; i < v.roof; i++) { const y0 = YF + 40 + i * ((D - 80) / v.roof), yy = y0 + ((D - 80) / v.roof - 14) / 2, rr0 = m.min(W * 0.35, ((D - 80) / v.roof - 14) * 0.44); a.box(X0 + 30, y0, Z0 + ch, X1 - 30, y0 + (D - 80) / v.roof - 14, Z1); a.cyl(cx, yy, Z1 - 3, Z1, rr0, 20); a.cyl(cx, yy, Z1 - 1, Z1, rr0 * 0.2, 8); a.box(cx - rr0 * 0.9, yy - 3, Z1 - 2, cx + rr0 * 0.9, yy + 3, Z1); a.box(cx - 3, yy - rr0 * 0.9, Z1 - 2, cx + 3, yy + rr0 * 0.9, Z1); a.circ(cx, yy, rr0, 'EQUIP-DETAIL'); }
  if (v.bank) { a.box(X0 + 40, yb, Z0 + 40, X1 - 40, YB, Z0 + ch - 60); for (let i = 0; i < 4; i++) fan(a, X0 + W * (0.2 + i * 0.2), Z0 + ch * 0.5, m.min(W * 0.08, ch * 0.22), YB - 4, YB); }
  a.rect(X0, YF, X1, YB, 'EQUIP'); for (let i = 1; i < 4; i++) a.line(X0, YF + D * i / 4, X1, YF + D * i / 4, 'EQUIP-DETAIL');
  a.log(`Added the steel shell with vertical corrugations, corner castings, a double end door with locking bars, a personnel door${v.roof ? ` and ${v.roof} roof cooling units with fans` : ''}${v.bank ? ' and an end cooling bank with fans' : ''} (plan and 3D).`);
}

/** a fibre patch tray: sliding 1U to 4U drawer with cassettes, adaptor rows and handles */
function fibretray(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, v.u);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1); a.box(X0 + ear + 14, YF, Z0 + 3, X1 - ear - 14, YF + 3, Z1 - 3);
  const bw = X1 - X0 - 2 * ear - 60, n = v.cass, cw = bw / n;
  for (let i = 0; i < n; i++) for (let r = 0; r < v.u; r++) { const x0 = X0 + ear + 30 + i * cw, z0 = Z0 + 6 + r * U; a.box(x0 + 1, YF - 1, z0, x0 + cw - 1, YF + 3, z0 + U - 12); for (let k = 0; k < 3; k++) a.box(x0 + 3 + k * (cw - 6) / 3, YF - 1.8, z0 + 4, x0 + 3 + (k + 0.8) * (cw - 6) / 3, YF - 0.8, z0 + U - 16); }
  a.box(X0 + ear + 8, YF - 5, Z0 + 4, X0 + ear + 22, YF + 1, Z1 - 4); a.box(X1 - ear - 22, YF - 5, Z0 + 4, X1 - ear - 8, YF + 1, Z1 - 4);
  a.box(cx - 40, YB - 4, Z0 + 3, cx + 40, YB, Z1 - 3); a.rect(X0 + ear, YF, X1 - ear, YB, 'EQUIP-DETAIL');
  a.log(`Added the ${v.u}U sliding drawer with ${n * v.u} cassettes of six fibre ports each, two pull handles, a rear cable entry and rack ears (plan and 3D).`);
}

/** an enterprise router: 1U fixed or 2U modular with slots, fan trays, ports, power supplies */
function erouter(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, v.u);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1);
  const x0 = X0 + ear + 6, x1 = X1 - ear - 6;
  if (v.mod) { const n = v.slots, sw = (x1 - x0 - 170) / n; for (let i = 0; i < n; i++) { const xa = x0 + i * sw; a.box(xa + 2, YF - 2, Z0 + 4, xa + sw - 2, YF + 3, Z1 - 4); ports(a, xa + 6, xa + sw - 6, Z0 + 8, Z0 + 20, YF - 3, 4, 3); ports(a, xa + 6, xa + sw - 6, Z0 + 26, Z0 + 38, YF - 3, 4, 3); a.box(xa + 8, YF - 2.4, Z1 - 14, xa + 18, YF, Z1 - 7); } a.box(x1 - 160, YF - 1, Z0 + 4, x1, YF + 3, Z1 - 4); for (let k = 0; k < 4; k++) fan(a, x1 - 120 + k * 40, (Z0 + Z1) / 2, 17, YF - 1, YF + 1); }
  else { ports(a, x0 + 10, x0 + 340, Z0 + 10, Z0 + 26, YF - 2, 8, 4); for (let i = 0; i < 4; i++) a.box(x0 + 360 + i * 26, YF - 2, Z0 + 10, x0 + 360 + i * 26 + 20, YF + 2, Z0 + 26); for (let i = 0; i < 6; i++) led(a, x1 - 90 + i * 10, Z0 + 28, YF - 0.4, 1.8); a.box(x1 - 90, YF - 2, Z0 + 6, x1 - 8, YF + 2, Z0 + 16); }
  a.box(x0 + 10, YB - 4, Z0 + 4, x0 + 150, YB, Z1 - 4); a.box(x1 - 150, YB - 4, Z0 + 4, x1 - 10, YB, Z1 - 4);
  a.log(`Added the ${v.u}U chassis with ${v.mod ? `${v.slots} module slots each with ports and a release latch and a four-fan tray` : 'a row of eight SFP cages, copper ports, a console jack and lights'}, rear power supplies and rack ears (plan and 3D).`);
}

/** an in-rack air conditioner: front grille, fan and display, a rear duct and an ear set */
function rackac(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, v.u);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1); a.box(X0 + ear + 10, YF, Z0 + 4, X1 - ear - 10, YF + 3, Z1 - 4);
  const gw = (X1 - X0 - 2 * ear) * 0.58; ribs(a, X0 + ear + 20, Z0 + 12, X0 + ear + 20 + gw, Z1 - 12, YF - 2, v.u * 5, true, 2.4, 3);
  for (let i = 0; i < v.u - 1 + 1; i++) fan(a, X0 + ear + 20 + gw / 2, Z0 + (i + 0.5) * U, 18, YF - 4, YF - 3);
  a.box(X1 - ear - 150, YF - 3, Z0 + 14, X1 - ear - 24, YF + 3, Z1 - 14); a.box(X1 - ear - 140, YF - 4, Z1 - U * 0.9, X1 - ear - 80, YF - 2, Z1 - 14); for (let i = 0; i < 3; i++) led(a, X1 - ear - 66 + i * 14, Z1 - 24, YF - 2.4, 2);
  a.box(X1 - ear - 124, YB - 18, Z0 + 20, X1 - ear - 20, YB, Z1 - 20); a.cyl(X1 - ear - 72, YB - 3, (Z0 + Z1) / 2, (Z0 + Z1) / 2, 0.01, 3);
  a.log(`Added the ${v.u}U cabinet with a louvred intake, ${v.u} fans, a display with status lights, a rear condensate duct and rack ears (plan and 3D).`);
}

/** a GPU server: a fan wall behind a drive row, ears, handles */
function gpusrv(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, v.u);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1);
  const x0 = X0 + ear + 6, x1 = X1 - ear - 6, drv = Z0 + 8, dz1 = Z0 + (Z1 - Z0) * 0.34;
  for (let i = 0; i < v.drv; i++) { const w = (x1 - x0) / v.drv; a.box(x0 + i * w + 1, YF - 1, drv, x0 + (i + 1) * w - 1, YF + 3, dz1); a.box(x0 + i * w + w * 0.15, YF - 1.8, drv + 4, x0 + i * w + w * 0.85, YF - 0.8, drv + 12); }
  const fy = dz1 + 6, fr = (Z1 - fy - 8) / 2 * 0.95; for (let i = 0; i < v.fans; i++) { const x = x0 + (i + 0.5) * ((x1 - x0) / v.fans); a.box(x - fr, YF + 0, fy, x + fr, YF + 3, Z1 - 8); fan(a, x, (fy + Z1 - 8) / 2, fr * 0.9, YF - 1, YF + 1.2); }
  a.box(x0 - 3, YF - 4, Z0 + 8, x0 + 6, YF + 1, Z1 - 8); a.box(x1 - 6, YF - 4, Z0 + 8, x1 + 3, YF + 1, Z1 - 8);
  for (let i = 0; i < v.gpu; i++) a.box(x0 + 20 + i * ((x1 - x0 - 100) / v.gpu), YB - 4, Z0 + 5, x0 + 20 + (i + 0.9) * ((x1 - x0 - 100) / v.gpu), YB, Z1 - 5);
  for (let i = 0; i < 4; i++) a.box(x1 - 90 + 0, YB - 4, Z0 + 5 + i * 0, x1 - 6, YB, Z1 - 5);
  a.log(`Added the ${v.u}U chassis with ${v.drv} drive trays, a wall of ${v.fans} large fans, two latch handles, a row of ${v.gpu} rear accelerator-card brackets, rear power supplies and rack ears (plan and 3D).`);
}

/** a top-loading drive enclosure: lid grid of 60 or 90 trays, front latches, cable arm */
function toploader(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, v.u);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1);
  const rows = v.rows, cols = v.cols, gx0 = X0 + ear + 14, gx1 = X1 - ear - 14, gy0 = YF + 36, gy1 = YB - 80;
  a.box(gx0 - 4, gy0 - 4, Z1 - 3, gx1 + 4, gy1 + 4, Z1);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x0 = gx0 + c * (gx1 - gx0) / cols, y0 = gy0 + r * (gy1 - gy0) / rows; a.box(x0 + 1.5, y0 + 1.5, Z1 - 4, x0 + (gx1 - gx0) / cols - 1.5, y0 + (gy1 - gy0) / rows - 1.5, Z1 - 1); a.box(x0 + (gx1 - gx0) / cols * 0.3, y0 + 3, Z1 - 1, x0 + (gx1 - gx0) / cols * 0.7, y0 + 7, Z1); }
  a.box(X0 + ear + 8, YF, Z0 + 2, X1 - ear - 8, YF + 3, Z1 - 2); for (const x of [X0 + ear + 40, X1 - ear - 40]) a.box(x - 14, YF - 4, Z0 + 6, x + 14, YF, Z1 - 6);
  for (let i = 0; i < 6; i++) led(a, cx - 30 + i * 12, Z1 - 7, YF - 0.4, 1.6);
  a.box(X0 + ear + 10, YB - 70, Z1 - 5, X1 - ear - 10, YB - 10, Z1 - 1); ports(a, X0 + ear + 20, X1 - ear - 20, Z0 + 8, Z0 + 18, YB - 3, 6, 3);
  a.log(`Added the ${v.u}U chassis with a lid grid of ${rows * cols} top-loading disk trays with pull tabs, front latches, status lights, a rear cable arm and rack ears (plan and 3D).`);
}

// ------------------------------------------------------------------------------------------ network
/** an outdoor access point: sealed dome, directional panel with a bracket or a box with external antennas on a pole mount */
function oap(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (v.kind === 'dome') { a.cyl(cx, cy, Z0, Z0 + H * 0.35, W * 0.48, 24); dome(a, cx, cy, Z0 + H * 0.35, W * 0.46, W * 0.46, H * 0.65); a.cyl(cx, cy, Z0 + H * 0.35, Z0 + H * 0.4, W * 0.5, 24); a.circ(cx, cy, W * 0.48, 'EQUIP'); a.circ(cx, cy, W * 0.3, 'EQUIP-DETAIL'); a.cyl(cx, cy, Z0 + H * 0.88, Z0 + H, 3, 8); a.box(cx - 6, YB - 10, Z0 + 4, cx + 6, YB, Z0 + H * 0.3); for (let i = 0; i < 3; i++) a.cyl(cx + W * 0.35 * m.cos(i * 2.09), cy + W * 0.35 * m.sin(i * 2.09), Z0, Z0 + 4, 4, 6); a.log('Added the round base ring, a domed cover, three base screws, a cable gland and a status light at the crown (plan and 3D).'); }
  else if (v.kind === 'panel') { a.box(X0 + 6, cy - D * 0.2, Z0 + H * 0.12, X1 - 6, cy + D * 0.2, Z1 - H * 0.04); a.box(X0 + 14, YF + 2, Z0 + H * 0.18, X1 - 14, cy - D * 0.2, Z1 - H * 0.1); ribs(a, X0 + 20, Z0 + H * 0.2, X1 - 20, Z1 - H * 0.12, cy + D * 0.2, 6, true, 3, 6); a.tube([[cx, YB - D * 0.2, Z0], [cx, YB - D * 0.2, Z1 - H * 0.2]], [18, 18], 12); for (const z of [Z0 + H * 0.22, Z1 - H * 0.22]) a.box(cx - 40, YB - D * 0.2 - 22, z - 8, cx + 40, cy + D * 0.2, z + 8); for (let i = 0; i < 2; i++) a.cyl(cx - 20 + i * 40, cy, Z0 + 2, Z0 + H * 0.12, 6, 8); a.log('Added the flat radome with a rear housing, cooling ribs, two clamp brackets on a mast pipe and two connector stubs underneath (plan and 3D).'); }
  else { a.prism(rr(X0 + W * 0.15, YF, X1 - W * 0.15, YB - 20, 10), Z0, Z0 + H * 0.42); a.poly(rr(X0 + W * 0.15, YF, X1 - W * 0.15, YB - 20, 10)); a.box(X0 + W * 0.2, YF - 0.5, Z0 + 8, X1 - W * 0.2, YF + 2, Z0 + H * 0.3); led(a, cx, Z0 + H * 0.36, YF - 0.5, 2.4); for (let i = 0; i < v.ant; i++) { const x = X0 + W * (0.12 + 0.76 * i / (v.ant - 1)); a.cyl(x, YF + 40, Z0 + H * 0.42, Z0 + H * 0.5, 9, 10); a.tube([[x, YF + 40, Z0 + H * 0.5], [x, YF + 40, Z1]], [6, 5.4], 10); a.circ(x, YF + 40, 6, 'EQUIP-DETAIL'); } a.tube([[cx, YB - 8, Z0], [cx, YB - 8, Z0 + H * 0.42]], [16, 16], 10); a.box(cx - 40, YB - 22, Z0 + 12, cx + 40, YB, Z0 + 28); a.log(`Added the sealed box with a status light and cable gland, a pole clamp bracket and ${v.ant} N-type antennas on screw bases (plan and 3D).`); }
}

function dome(a, ox, oy, z0, rx, ry, h, n = 9) { const secs = []; for (let i = 0; i <= n; i++) { const th = (i / n) * m.PI * 0.5 * 0.985, r = m.cos(th); secs.push({ z: z0 + h * m.sin(th), x: ox, y: oy, rx: rx * r + 0.01, ry: ry * r + 0.01 }); } a.add(loft(secs, 24)); }

/** a small form-factor optical transceiver: metal cage, a latch bail, duplex ports or a copper jack */
function sfp(a, v) {
  const { X0, X1, YB, Z0, Z1, cx, W, D, H } = a, YF = a.YF + (v.kind === 'dac' ? 78 : 8);
  a.outline(); a.box(X0, YF + 8, Z0, X1, YB, Z1); a.box(X0 + 1.5, YF + 4, Z0 + 1.5, X1 - 1.5, YF + 8, Z1 - 1.5);
  if (v.kind === 'rj45') { a.box(X0 + 2, YF, Z0 + 3, X1 - 2, YF + 4, Z1 - 3); a.box(X0 + 4, YF - 0.5, Z0 + 5, X1 - 4, YF + 2, Z1 - 5); for (let i = 0; i < 8; i++) a.box(X0 + 4.5 + i * ((W - 9) / 8), YF + 1, Z0 + 6, X0 + 4.5 + (i + 0.5) * ((W - 9) / 8), YF + 3, Z0 + 9); }
  else if (v.kind === 'dac') { a.tube([[cx, YF + 4, (Z0 + Z1) / 2], [cx, YF - 20, (Z0 + Z1) / 2]], [W * 0.38, W * 0.34], 12); a.tube([[cx, YF - 20, (Z0 + Z1) / 2], [cx, a.YF + 2, (Z0 + Z1) / 2]], [W * 0.12, W * 0.12], 10); }
  else { const n = v.kind === 'qsfp' ? 1 : 2; for (let i = 0; i < n; i++) { const x = n === 1 ? cx : cx + (i - 0.5) * (W * 0.46); a.box(x - (n === 1 ? W * 0.3 : W * 0.2), YF, Z0 + 3, x + (n === 1 ? W * 0.3 : W * 0.2), YF + 6, Z1 - 3); a.ycyl(YF - 0.4, YF + 0.6, x - (n === 1 ? W * 0.1 : 0), (Z0 + Z1) / 2, 1.8, 8); } }
  a.tube([[X0 + 2, YF + 4, Z1 + 0], [X0 + 2, YF - 6, Z1 - 3]], [1.2, 1.2], 6); a.box(X0 + 2, YF - 8, Z0 + 4, X1 - 2, YF - 6, Z1 - 4);
  for (let i = 0; i < 4; i++) a.box(X0 + 4 + i * 1, YB - 22, Z1 - 0.3, X0 + 5 + i * 1, YB - 12, Z1);
  a.log(`Added the metal housing with a ${v.kind === 'rj45' ? 'copper jack' : v.kind === 'dac' ? 'cable boot with a short cable' : v.kind === 'qsfp' ? 'multi-fibre optical port' : 'pair of optical ports'}, a latch bail and a rear edge connector (plan and 3D).`);
}

/** a media converter: desk box, DIN unit, or a rack chassis with many slots */
function mconv(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a;
  a.outline();
  if (v.kind === 'rack') { const ear = ears(a, v.u); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1); const n = v.slots, sw = (X1 - X0 - 2 * ear - 30) / n; for (let i = 0; i < n; i++) { const x0 = X0 + ear + 14 + i * sw; a.box(x0 + 1, YF - 1, Z0 + 4, x0 + sw - 1, YF + 3, Z1 - 4); ports(a, x0 + 3, x0 + sw - 3, Z0 + 12, Z0 + 24, YF - 2, 1, 3); a.box(x0 + 3, YF - 2, Z1 - 24, x0 + sw - 3, YF, Z1 - 10); led(a, x0 + sw / 2, Z1 - 7, YF - 0.4, 1.4); } a.box(X0 + ear + 6, YB - 3, Z0 + 5, X1 - ear - 6, YB, Z1 - 5); a.log(`Added the ${v.u}U chassis with ${n} converter cards each with an optical and a copper port, lights and rack ears (plan and 3D).`); }
  else if (v.kind === 'din') { a.box(X0, YF + 10, Z0, X1, YB, Z1); a.box(X0 + 2, YF, Z0 + 14, X1 - 2, YF + 10, Z1 - 14); ports(a, X0 + 6, X1 - 6, Z1 - 12, Z1 - 4, YB - 4, 4, 4); ports(a, X0 + 6, X1 - 6, Z0 + 4, Z0 + 12, YB - 4, 4, 4); a.box(X0 + 8, YF - 1, Z0 + 20, X1 - 8, YF + 1, Z0 + 34); for (let i = 0; i < 4; i++) led(a, X0 + 10 + i * 10, Z1 - 20, YF - 0.4, 1.8); a.box(cx - 14, YB, Z0 + 10, cx + 14, YB + 0, Z1 - 10); a.log('Added the narrow metal case with terminal blocks above and below, a port window on the front, status lights and a rear rail clip (plan and 3D).'); }
  else { a.prism(rr(X0, YF, X1, YB, 6), Z0 + 3, Z1); a.poly(rr(X0, YF, X1, YB, 6)); for (const x of [X0 + 10, X1 - 10]) for (const y of [YF + 10, YB - 10]) a.cyl(x, y, Z0, Z0 + 3, 4, 6); a.box(X0 + W * 0.1, YF - 0.6, Z0 + 8, X0 + W * 0.45, YF + 2, Z1 - 8); a.box(X0 + W * 0.55, YF - 0.6, Z0 + 8, X1 - W * 0.1, YF + 2, Z1 - 8); for (let i = 0; i < 4; i++) led(a, X0 + W * 0.15 + i * 10, Z1 - 4, YF - 0.4, 1.4); a.cyl(X1 - 14, YB - 1, Z0 + 10, Z0 + 10, 0.01, 3); a.box(X1 - 22, YB - 2, Z0 + 8, X1 - 6, YB, Z0 + 20); a.log('Added the small rounded box with an optical cage and a copper jack at the front, lights, a power inlet at the back and four feet (plan and 3D).'); }
}

/** a wiring backboard with punch-down blocks: plywood panel, rows of blocks, cable rings and labels */
function punchboard(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a;
  a.outline(); a.box(X0, YB - 19, Z0, X1, YB, Z1); a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL');
  const bw = v.blk === 66 ? 150 : 200, bh = v.blk === 66 ? 54 : 64, rows = v.rows, cols = m.floor((W - 40) / (bw + 18));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = X0 + 20 + c * ((W - 40) / cols) + ((W - 40) / cols - bw) / 2, z0 = Z1 - 60 - (r + 1) * (bh + 70);
    a.box(x0, YB - 19 - 9, z0, x0 + bw, YB - 19, z0 + bh);
    const nn = v.blk === 66 ? 25 : 20; for (let k = 0; k < nn; k += 2) a.box(x0 + 4 + k * ((bw - 8) / nn), YB - 19 - 13, z0 + 4, x0 + 4 + (k + 1) * ((bw - 8) / nn) - 1.4, YB - 19 - 9, z0 + bh - 4);
    a.box(x0 + 6, YB - 19 - 11, z0 + bh + 8, x0 + bw - 6, YB - 19 - 9, z0 + bh + 20); a.box(x0 + 6, YB - 19 - 11, z0 - 22, x0 + bw - 6, YB - 19 - 9, z0 - 6);
    for (let k = 0; k < 4; k++) a.ycyl(YB - 19 - 22, YB - 19, x0 + 12 + k * ((bw - 24) / 3), z0 - 40, 9, 8);
  }
  for (let c = 0; c < cols; c++) { const x = X0 + 20 + (c + 0.5) * ((W - 40) / cols); a.box(x - 22, YB - 19 - 8, Z0 + 20, x + 22, YB - 19, Z0 + 52); }
  for (const x of [X0 + 14, X1 - 14]) for (const z of [Z0 + 14, Z1 - 14]) a.ycyl(YB - 21, YB - 19, x, z, 4, 8);
  a.log(`Added the plywood backboard with ${rows * cols} ${v.blk} blocks in rows with label strips, cable rings below each block and four screw heads (plan and 3D).`);
}

/** a satellite terminal: dish with a rim and feed arm, or a flat panel terminal, on a mast and base */
function vsat(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, r = v.r, dz = Z0 + H - r - 20;
  a.outline('EQUIP-DETAIL');
  if (v.flat) {
    a.box(cx - r, YF + 30, dz - r * 0.75, cx + r, YF + 70, dz + r * 0.75); plate(a, cx - r + 10, dz - r * 0.75 + 10, cx + r - 10, dz + r * 0.75 - 10, YF + 24, YF + 30, 8); a.box(cx - 30, YF + 70, dz - 30, cx + 30, YB - 20, dz + 30);
    a.cyl(cx, YB - 40, Z0 + 40, dz - 10, 28, 16); a.prism(rr(cx - 150, YB - 190, cx + 150, YB - 10, 20), Z0, Z0 + 40); for (let i = 0; i < 4; i++) a.cyl(cx + (i % 2 ? 110 : -110), YB - 40 - (i > 1 ? 120 : 0), Z0 + 40, Z0 + 52, 12, 8);
    a.tube([[cx, YB - 90, Z0 + 40], [cx, YB - 90, Z0 + 20]], [4, 4], 6);
    a.log('Added the flat panel terminal on a tilt head, a round mast, a plate base with four anchor bolt heads and a cable (plan and 3D).'); return;
  }
  dish(a, cx, dz, r, YF + 20, YF + 20 + r * 0.45); a.ycyl(YF + 20 + r * 0.45, YB - 80, cx, dz, 18, 10);
  a.box(cx - 40, YB - 100, dz - 40, cx + 40, YB - 60, dz + 40);
  a.tube([[cx, YF + 20, dz - r * 0.9], [cx, YF - 0.01, dz - r * 0.4]], [3, 3], 6);
  a.tube([[cx, YF + 20 + r * 0.15, dz - r * 0.9], [cx, YF + 6, dz + r * 0.3]], [5, 4], 8); a.box(cx - 14, YF + 2, dz + r * 0.28, cx + 14, YF + 24, dz + r * 0.42);
  a.cyl(cx, YB - 100, Z0 + 20, dz - 40, 30, 14); a.prism(rr(cx - 160, YB - 260, cx + 160, YB - 20, 24), Z0, Z0 + 20);
  a.box(cx - 24, YB - 100, Z0 + 20, cx + 24, YB - 70, Z0 + 20 + r * 0.5);
  a.circ(cx, YF + 20, r, 'EQUIP');
  a.log('Added the conical dish with a rim, a feed arm with a receiver box, a rear hub and tilt bracket, a round mast with a brace and a plate base (plan and 3D).');
}

/** an optical network terminal: wall box with a lid, ports and lights; or an outdoor enclosure with a hinged door */
function ont(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline(); a.prism(rr(X0, YF, X1, YB, 12), Z0, Z1); a.poly(rr(X0, YF, X1, YB, 12));
  if (v.kind === 'outdoor') { a.box(X0 + 14, YF - 3, Z0 + 14, X1 - 14, YF + 3, Z1 - 14); a.box(X1 - 30, YF - 6, (Z0 + Z1) / 2 - 20, X1 - 20, YF + 0, (Z0 + Z1) / 2 + 20); for (const z of [Z0 + 20, Z1 - 30]) a.xcyl(X0 + 4, X0 + 14, YF + 4, z, 4, 8); for (let i = 0; i < 3; i++) a.cyl(X0 + W * 0.25 + i * W * 0.22, YB - D * 0.3, Z0, Z0 - 0 + 0.02, 0.01, 3); for (let i = 0; i < 3; i++) a.cyl(X0 + W * 0.25 + i * W * 0.22, cy, Z0, Z0 + 12, 8, 8); a.box(X0 + W * 0.2, YF - 2, Z1 - 40, X0 + W * 0.5, YF + 0, Z1 - 22); for (const x of [X0 + 20, X1 - 20]) a.box(x - 10, YB, Z0 + 20, x + 10, YB, Z1 - 20);
    a.log('Added the weather box with a gasketed hinged door on two hinges, a latch with a lock tab, a label window, three cable glands underneath and two mounting tabs (plan and 3D).'); return; }
  const lid = a.box(X0 + W * 0.1, YF - 1, Z0 + H * 0.5, X1 - W * 0.1, YF + 2, Z1 - H * 0.08); void lid;
  for (let i = 0; i < 5; i++) led(a, X0 + W * 0.18 + i * (W * 0.14), Z0 + H * 0.4, YF - 0.4, 2); a.box(X0 + W * 0.1, YF - 0.5, Z0 + H * 0.08, X1 - W * 0.1, YF + 1, Z0 + H * 0.3);
  for (let i = 0; i < v.lan; i++) a.box(X0 + W * 0.14 + i * ((W * 0.72) / v.lan), YB - 2, Z0 + H * 0.12, X0 + W * 0.14 + (i + 0.8) * ((W * 0.72) / v.lan), YB, Z0 + H * 0.3);
  a.cyl(X1 - 14, YB - 3, Z0 + 12, Z0 + 14, 5, 8); a.box(X0 + 12, YB - 3, Z0 + 8, X0 + 40, YB, Z0 + 20);
  a.log(`Added the rounded wall box with a hinged fibre cover, ${5} status lights, ${v.lan} network ports, a power jack and a rear wall plate (plan and 3D).`);
}

/** a serial console server: 1U with rows of RJ45 ports, two network jacks, power and lights */
function console1u(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ear = ears(a, 1);
  a.outline(); a.box(X0 + ear, YF + 3, Z0 + 1, X1 - ear, YB, Z1 - 1);
  const x0 = X0 + ear + 8, x1 = X1 - ear - 8, rows = v.rows, per = v.ports / rows, pw = (x1 - x0 - 190) / per;
  for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) { const z0 = Z0 + 5 + r * ((Z1 - Z0 - 10) / rows); a.box(x0 + i * pw + 1.5, YF - 1.2, z0 + 2, x0 + (i + 1) * pw - 1.5, YF + 3, z0 + (Z1 - Z0 - 10) / rows - 2); led(a, x0 + i * pw + pw / 2, z0 + (Z1 - Z0 - 10) / rows - 4.5, YF - 1.4, 0.9); }
  a.box(x1 - 180, YF - 1, Z0 + 5, x1, YF + 3, Z1 - 5); for (let i = 0; i < 2; i++) a.box(x1 - 170 + i * 36, YF - 2, Z0 + 8, x1 - 146 + i * 36, YF + 2, Z0 + 22); for (let i = 0; i < 6; i++) led(a, x1 - 80 + i * 12, Z1 - 12, YF - 0.4, 2); a.box(x1 - 30, YF - 2, Z0 + 8, x1 - 8, YF + 2, Z0 + 20);
  a.box(x0 + 10, YB - 4, Z0 + 4, x0 + 80, YB, Z1 - 4); a.box(x1 - 80, YB - 4, Z0 + 4, x1 - 10, YB, Z1 - 4);
  a.log(`Added the 1U chassis with ${v.ports} console ports in ${rows} row${rows > 1 ? 's' : ''} with lights, two network jacks, a reset switch, rear power inlets and rack ears (plan and 3D).`);
}

/** a swing-out wall rack: fixed wall frame, hinged equipment frame with a glass door, lock and side vents */
function swingrack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, fw = 22;
  a.outline('EQUIP-DETAIL');
  a.box(X0 + 20, YB - 40, Z0, X1 - 20, YB, Z1); a.box(X0 + 20, YB - 40, Z0, X0 + 20 + fw, YB, Z1); a.box(X1 - 20 - fw, YB - 40, Z0, X1 - 20, YB, Z1);
  for (let i = 0; i <= 3; i++) a.box(X0 + 20, YB - 40, Z0 + i * (H - 14) / 3, X1 - 20, YB, Z0 + i * (H - 14) / 3 + 14);
  const fz0 = Z0 + 10, fz1 = Z1 - 10;
  a.box(X0, YF, fz0, X1, YB - 50, fz0 + 12); a.box(X0, YF, fz1 - 12, X1, YB - 50, fz1); a.box(X0, YF, fz0, X0 + 22, YB - 50, fz1); a.box(X1 - 22, YF, fz0, X1, YB - 50, fz1);
  a.box(X0 + 22, YF + 20, fz0 + 12, X0 + 22 + 16, YF + 40, fz1 - 12); a.box(X1 - 22 - 16, YF + 20, fz0 + 12, X1 - 22, YF + 40, fz1 - 12);
  for (let i = 0; i < v.u; i++) for (const zz of [0.17, 0.83]) { a.box(X0 + 24, YF + 20, fz0 + 18 + (i + zz) * U - 4, X0 + 38, YF + 24, fz0 + 18 + (i + zz) * U + 4); a.box(X1 - 38, YF + 20, fz0 + 18 + (i + zz) * U - 4, X1 - 24, YF + 24, fz0 + 18 + (i + zz) * U + 4); }
  plate(a, X0 + 28, fz0 + 24, X1 - 28, fz1 - 24, YF - 0, YF + 8, 10); plate(a, X0 + 42, fz0 + 38, X1 - 42, fz1 - 38, YF - 1.6, YF, 4);
  a.box(X1 - 60, YF - 6, (fz0 + fz1) / 2 - 20, X1 - 40, YF, (fz0 + fz1) / 2 + 20); a.box(X0 + 4, YB - 80, fz0 + 40, X0 + 14, YB - 50, fz0 + 80);
  for (const z of [fz0 + 50, (fz0 + fz1) / 2, fz1 - 90]) a.cyl(X0 - 0, YB - 50 + 10, z, z + 30, 6, 8);
  for (let i = 0; i < 6; i++) ribs(a, X0, fz0 + 30, X0 + 1, fz1 - 30, YF + 60 + i * 10, 1, true, 1, 1);
  ribs(a, X1 - 22, fz0 + 40, X1, fz1 - 40, YF + 60, 6, true, 5, 100);
  a.line(X0, YB - 50, X1, YB - 50, 'EQUIP'); a.arc(X0 + 10, YB - 45, 280, 180, 270);
  a.log(`Added the fixed wall frame with cross bars, the hinged ${v.u}U equipment frame with threaded rack rails, a glass door with a lock, side vent slots and two hinge barrels (plan and 3D).`);
}

/** a cable box or reel: corrugated pull box, wooden reel, plastic reel or steel drum */
function cablereel(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (v.kind === 'box') { a.box(X0, YF, Z0, X1, YB, Z1); a.box(X0 + 3, YF - 0, Z1 - 3, X1 - 3, YB, Z1); a.box(cx - 40, YF - 1, Z0 + H * 0.55, cx + 40, YF + 1, Z0 + H * 0.8); a.ycyl(YF - 1, YF + 1, cx - W * 0.3, Z0 + H * 0.45, 22, 14); ribs(a, X0 + 20, Z0 + 20, X0 + 30, Z1 - 20, YF - 1, 1, false, 2, 1); a.box(X1 - 80, YF - 1.2, Z0 + 30, X1 - 20, YF + 1, Z0 + 70); a.log('Added the corrugated carton with a hinged top, a round payout hole with a cable end, a label and a handle cut-out (plan and 3D).'); return; }
  const fr = H * 0.5, ft = m.min(W * 0.1, 40), cz = Z0 + fr;
  const wood = v.kind === 'wood';
  for (const [x0, x1] of [[X0, X0 + ft], [X1 - ft, X1]]) { a.xcyl(x0, x1, cy, cz, fr, 28); a.xcyl(x0 - 0.01, x1 + 0.01, cy, cz, fr * 0.12, 10); }
  a.xcyl(X0 + ft, X1 - ft, cy, cz, fr * 0.32, 20); a.xcyl(X0 + ft, X1 - ft, cy, cz, fr * (wood ? 0.74 : 0.82), 28);
  if (wood) for (let i = 0; i < 4; i++) a.xcyl(X0 + ft * 0.4, X1 - ft * 0.4, cy + (i % 2 ? fr * 0.72 : -fr * 0.72) * 0.0, cz + fr * 0.0 + (i - 1.5) * 0, 0.01, 3);
  for (let i = 0; i < 4; i++) { const an = i * m.PI / 2 + 0.4; a.xcyl(X0 - 0, X0 + 3, cy + m.cos(an) * fr * 0.55, cz + m.sin(an) * fr * 0.55, fr * 0.08, 8); a.xcyl(X1 - 3, X1, cy + m.cos(an) * fr * 0.55, cz + m.sin(an) * fr * 0.55, fr * 0.08, 8); }
  a.box(X0 + ft, cy - 2, Z0, X1 - ft, cy + 2, Z0 + 2);
  a.circ(cx, cy, fr * 0.1, 'EQUIP-DETAIL');
  a.log(`Added two ${wood ? 'wooden' : v.kind === 'drum' ? 'steel' : 'moulded plastic'} flanges with an arbor hole and bolt holes, a core and the wound cable layer between them (plan and 3D).`);
}

/** a video conferencing bar: long body with a camera, mic holes, speaker grille and a stand or wall mount; or on a cart with a screen */
function vcbar(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (v.cart) {
    a.prism(rr(X0 + W * 0.2, YF + D * 0.1, X1 - W * 0.2, YB - D * 0.1, 30), Z0 + 60, Z0 + 90); for (const x of [X0 + W * 0.25, X1 - W * 0.25]) for (const y of [YF + D * 0.18, YB - D * 0.18]) a.caster(x, y, 100);
    a.cyl(cx, cy, Z0 + 90, Z1 - H * 0.55, 28, 14); plate(a, X0 + W * 0.02, Z1 - H * 0.52, X1 - W * 0.02, Z1 - 4, cy - 20, cy + 6, 20); plate(a, X0 + W * 0.05, Z1 - H * 0.5, X1 - W * 0.05, Z1 - H * 0.04, cy - 22, cy - 20, 8);
    a.box(cx - W * 0.3, cy - 40, Z1 - H * 0.62, cx + W * 0.3, cy - 14, Z1 - H * 0.54); a.ycyl(cy - 48, cy - 40, cx, Z1 - H * 0.58, 9, 10); ribs(a, cx - W * 0.28, Z1 - H * 0.615, cx + W * 0.28, Z1 - H * 0.545, cy - 41, 1, true, 3, 1);
    a.box(cx - 100, cy - 30, Z0 + 150, cx + 100, cy + 30, Z0 + 260); a.log('Added the wheeled base with four casters, a pole, a flat screen, a camera bar on a shelf with a lens and a speaker grille, and a small rack box on the pole (plan and 3D).'); return;
  }
  a.prism(rr(X0, YF, X1, YB, D * 0.4), Z0 + 22, Z1); a.poly(rr(X0, YF, X1, YB, D * 0.4));
  a.ycyl(YF - 0.6, YF + 2, cx, Z0 + 22 + (Z1 - Z0 - 22) * 0.62, 8, 12); led(a, cx, Z0 + 22 + (Z1 - Z0 - 22) * 0.62 + 12, YF - 0.2, 1.2);
  a.box(X0 + W * 0.06, YF - 0.5, Z0 + 28, cx - W * 0.1, YF + 1.5, Z1 - 8); a.box(cx + W * 0.1, YF - 0.5, Z0 + 28, X1 - W * 0.06, YF + 1.5, Z1 - 8);
  for (let i = 0; i < 8; i++) a.cyl(cx - W * 0.06 + i * (W * 0.12 / 7), YF + 6, Z1, Z1, 0.01, 3);
  for (let i = 0; i < 6; i++) a.ycyl(YF - 0.4, YF + 0.6, cx - W * 0.2 + i * (W * 0.4 / 5), Z1 - 8, 1.6, 6);
  if (v.stand) { a.prism(rr(cx - W * 0.28, YF + D * 0.2, cx + W * 0.28, YB - D * 0.05, 8), Z0, Z0 + 22); a.box(cx - 14, YF + D * 0.35, Z0 + 18, cx + 14, YB - D * 0.3, Z0 + 28); a.cyl(cx, cy, Z0 + 14, Z0 + 24, 12, 8); }
  else { a.box(cx - W * 0.3, YB - 10, Z0 + 22, cx + W * 0.3, YB, Z1 - 4); for (const x of [cx - W * 0.2, cx + W * 0.2]) a.ycyl(YB, YB, x, (Z0 + Z1) / 2, 0.01, 3); }
  a.log(`Added the rounded bar with a camera lens and a light, two speaker grilles, a row of microphone holes and ${v.stand ? 'a table stand with a hinge' : 'a rear wall bracket plate'} (plan and 3D).`);
}

/** a hospitality wall-plate access point: low square plate with a wall bracket, status light, two LAN ports */
function wallap(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline(); plate(a, X0, Z0, X1, Z1, YF + 8, YB, 14); plate(a, X0 + 4, Z0 + 4, X1 - 4, Z1 - 4, YF, YF + 8, 12);
  led(a, cx, Z1 - 12, YF - 0.5, 2.6); a.ycyl(YF - 0.3, YF, cx, (Z0 + Z1) / 2, W * 0.12, 18); ports(a, X0 + W * 0.2, X1 - W * 0.2, Z0 + 10, Z0 + 20, YF - 0.5, v.ports, 1.2);
  a.box(X0 + W * 0.1, YB - 0, Z0 + 10, X1 - W * 0.1, YB, Z1 - 10); for (let i = 0; i < 3; i++) a.box(X0 + 10 + i * 14, YF + 2, Z0 + 4, X0 + 14 + i * 14, YF + 5, Z0 + 7);
  if (v.phone) { a.box(X1 - W * 0.32, YF - 0.6, (Z0 + Z1) / 2 - 8, X1 - W * 0.14, YF + 1, (Z0 + Z1) / 2 + 8); }
  a.log(`Added the low plate with a bevelled cover, a status light, a round antenna window, ${v.ports} network port${v.ports > 1 ? 's' : ''} on the bottom edge${v.phone ? ' and a phone jack' : ''}, and a rear wall bracket (plan and 3D).`);
}

// ------------------------------------------------------------------------------------------ families
const DESK = [
  fam({ cat: 'computer/desktop', title: 'Generic curved ultrawide monitor',
    desc: (v) => `Curved ultrawide monitor, ${v.R} R, with a bent bezel built from short segments, glass, a rear housing with ports, a neck and a flat foot.`,
    vs: [[ '29 in, 21:9', ...[uw(29, 'a', 2300)].map((o) => [o.w, 8.6, o.h, 0, { R: 2300, ph: o.ph }])[0]], ['34 in, 21:9, 1800R', ...[uw(34, 'a', 1800)].map((o) => [o.w, 9, o.h, 0, { R: 1800, ph: o.ph }])[0]], ['38 in, 21:9, 2300R', ...[uw(38, 'a', 2300)].map((o) => [o.w, 9.4, o.h, 0, { R: 2300, ph: o.ph }])[0]], ['40 in, 21:9, 2500R', ...[uw(40, 'a', 2500)].map((o) => [o.w, 9.4, o.h, 0, { R: 2500, ph: o.ph }])[0]], ['45 in, 21:9, 800R', ...[uw(45, 'a', 800)].map((o) => [o.w, 11.4, o.h, 0, { R: 800, ph: o.ph }])[0]], ['49 in, 32:9, 1000R', ...[uw(49, 'b', 1000)].map((o) => [o.w, 11.6, o.h, 0, { R: 1000, ph: o.ph }])[0]], ['57 in, 32:9, 1000R', ...[uw(57, 'b', 1000)].map((o) => [o.w, 12.6, o.h, 0, { R: 1000, ph: o.ph }])[0]]],
    build: curved }),
  fam({ cat: 'computer/desktop', title: 'Generic liquid-cooled gaming tower',
    desc: (v) => `Tower with a mesh front and light strip, a top radiator with ${v.fans} fans and two coolant hoses, a glass side panel, rear power supply and ${v.slots} expansion slots.`,
    vs: [['mid tower, 240 mm radiator', 8.7, 17.5, 18.4, 0, { fans: 2, slots: 7 }], ['mid tower, 280 mm radiator', 9.2, 18.6, 19.5, 0, { fans: 2, slots: 7 }], ['full tower, 360 mm radiator', 9.8, 21, 21.5, 0, { fans: 3, slots: 8 }], ['compact tower, 240 mm radiator', 8.2, 16, 17.2, 0, { fans: 2, slots: 4 }], ['slim tower, 240 mm radiator', 7.6, 17, 16.2, 0, { fans: 2, slots: 4 }]],
    build: lctower }),
  fam({ cat: 'computer/desktop', title: 'Generic small form factor PC',
    desc: (v) => `Rounded ${v.handle ? 'carry-handle ' : ''}body with a vented top, side perforation, a power button and front ports, rear ports and four feet.`,
    vs: [['cube, 8 litre', 7.2, 7.2, 6.2, 0, { handle: 0 }], ['cube, 12 litre', 8.3, 8.3, 7.4, 0, { handle: 0 }], ['cube with handle, 14 litre', 9, 9, 8.4, 0, { handle: 1 }], ['slab, 6 litre', 9.5, 8, 3.8, 0, { handle: 0 }], ['tall, 15 litre', 6.6, 10.2, 13, 0, { handle: 0 }], ['wide cube, 18 litre', 11, 9, 10, 0, { handle: 1 }]],
    build: sff }),
  fam({ cat: 'computer/desktop', title: 'Generic single-board computer',
    desc: (v) => v.cased ? 'Two-part case with a vented lid, side port cutouts, a card slot opening and four feet.' : `Bare board on four standoffs with the processor under a heat-spreader, ${v.usb} USB ports in stacked pairs, a network jack, a 40-pin header, display and power connectors and a card slot.`,
    vs: [['credit-card board, 2 USB', 3.4, 2.25, 0.85, 0, { usb: 2, cased: 0 }], ['credit-card board, 4 USB', 3.4, 2.25, 0.85, 0, { usb: 4, cased: 0 }], ['large board, 4 USB', 4.3, 3.0, 0.9, 0, { usb: 4, cased: 0 }], ['small board, 2 USB', 2.6, 1.2, 0.85, 0, { usb: 2, cased: 0 }], ['in vented case, credit-card', 3.7, 2.6, 1.2, 0, { cased: 1 }], ['in vented case, large board', 4.7, 3.4, 1.4, 0, { cased: 1 }]],
    build: sbc }),
  fam({ cat: 'computer/desktop', title: 'Generic dual monitor stand',
    desc: (v) => `Two ${v.stack ? 'stacked' : 'side-by-side'} flat panels with bezels and glass, rear mounts, two arm clamps on a round pole and a weighted base plate.`,
    vs: [['two 24 in, side by side', ...(() => { const o = dm(24, 0); return [o.w, 9.5, o.h, 0, o]; })()], ['two 27 in, side by side', ...(() => { const o = dm(27, 0); return [o.w, 9.5, o.h, 0, o]; })()], ['two 32 in, side by side', ...(() => { const o = dm(32, 0); return [o.w, 9.5, o.h, 0, o]; })()], ['two 24 in, stacked', ...(() => { const o = dm(24, 1); return [o.w, 9.5, o.h, 0, o]; })()], ['two 27 in, stacked', ...(() => { const o = dm(27, 1); return [o.w, 9.5, o.h, 0, o]; })()]],
    build: dualmon }),
  fam({ cat: 'computer/desktop', title: 'Generic closed laptop',
    desc: (v) => `Closed laptop with a seam between base and lid, a hinge strip with barrel, four feet, ${v.ports} side port cutouts a side, rear vent slits and a logo disc.`,
    vs: [['13 in, thin', 11.7, 8.2, 0.6, 0, { base: 0.6, ports: 2 }], ['14 in, light', 12.3, 8.7, 0.68, 0, { base: 0.6, ports: 3 }], ['15 in, standard', 14.1, 9.4, 0.78, 0, { base: 0.62, ports: 3 }], ['16 in, workstation', 14.2, 10, 1.0, 0, { base: 0.65, ports: 4 }], ['17 in, desktop replacement', 15.8, 10.7, 1.15, 0, { base: 0.66, ports: 4 }]],
    build: closedlap }),
  fam({ cat: 'computer/desktop', title: 'Generic beige tube-era computer',
    desc: (v) => v.kind === 'aio' ? 'Beige shell with a tube screen, bezel controls and a drive bay row under it.' : 'Beige case with drive bays, a power button, status lights and rear vents, and the tube monitor with a bezel, controls, tapering rear cone and a swivel base.',
    vs: [['desktop case with 14 in monitor', 16.5, 16.5, 18, 0, { kind: 'desk', ch: 150 }], ['desktop case with 17 in monitor', 18.5, 18, 20.4, 0, { kind: 'desk', ch: 160 }], ['mini tower beside 15 in monitor', 24, 17, 17, 0, { kind: 'tower' }], ['all-in-one, 9 in screen', 11, 12.5, 14, 0, { kind: 'aio' }]],
    build: retro }),
  fam({ cat: 'computer/desktop', title: 'Generic VESA wall arm',
    desc: (v) => `${v.segs > 1 ? 'Two-joint' : 'Single'} ${v.spring ? 'gas-spring ' : ''}arm${v.dual ? 's' : ''} on a wall plate with four screws, pivot barrels, a tilt knuckle and a 100 mm bolt-hole head plate.`,
    vs: [['tilt only, 3 in reach', 5, 4.6, 7, 0, { segs: 1 }], ['single swing, 12 in reach', 9, 13, 7, 0, { segs: 1 }], ['two-joint, 20 in reach', 12, 21, 7, 0, { segs: 2 }], ['gas spring, 24 in reach', 12, 25, 8, 0, { segs: 2, spring: 1 }], ['dual two-joint, 20 in reach', 26, 21, 7, 0, { segs: 2, dual: 1 }]],
    build: vesa }),
  fam({ cat: 'computer/desktop', title: 'Generic tablet stand',
    desc: (v) => ({ wedge: 'Folding A-frame base with a front lip, a leaning back plate and the tablet seated in the lip.', pole: 'Plate base with a collar, a tall round pole, a head block and the tablet in a lipped cradle with side clips.', goose: 'Weighted round base, a flexible neck with bends, a clamp block and the tablet in a lipped cradle.', arm: 'Weighted round base, a two-joint desk arm with pivot knobs and the tablet in a lipped cradle.' }[v.kind]),
    vs: [['folding wedge, 10 in tablet', 10.5, 6, 8.8, 0, { kind: 'wedge', tw: 9.8, th: 7 }], ['gooseneck, 11 in tablet', 10, 9.5, 18, 0, { kind: 'goose', tw: 9.9, th: 7.3 }], ['desk arm, 13 in tablet', 12, 11, 22, 0, { kind: 'arm', tw: 11.3, th: 8.5 }], ['floor pole, 12.9 in tablet', 16, 18, 48, 0, { kind: 'pole', tw: 11, th: 8.5 }]],
    build: tabstand }),
];

const PER = [
  fam({ cat: 'computer/peripherals', title: 'Generic split ergonomic keyboard',
    desc: (v) => `Two angled halves with ${v.cols * 4 + 3} keys each in a staggered grid with a thumb cluster${v.wrist ? ', cushioned wrist pads' : ''} and a link cable.`,
    vs: [['5 column halves', 14, 8, 1.3, 0, { cols: 5, gap: 70, wrist: 0 }], ['6 column halves', 16, 8, 1.3, 0, { cols: 6, gap: 80, wrist: 0 }], ['6 column halves, wrist pads', 16, 10, 1.3, 0, { cols: 6, gap: 80, wrist: 1 }], ['7 column halves, wide gap', 20, 8.5, 1.3, 0, { cols: 7, gap: 200, wrist: 0 }]],
    build: splitkb }),
  fam({ cat: 'computer/peripherals', title: 'Generic game controller',
    desc: (v) => v.stick ? `Angled box with an upper deck, a ball-top stick on a round gate, ${v.btn} push buttons and three menu buttons.` : `Shaped body with two grips, two capped sticks, a cross direction pad, four face buttons, ${v.paddles ? 'two rear paddles, ' : ''}shoulder buttons with triggers and three menu buttons.`,
    vs: [['two-grip pad, standard', 6.2, 4, 2.4, 0, { }], ['two-grip pad, compact', 5.4, 3.5, 2.1, 0, { }], ['two-grip pad with rear paddles', 6.3, 4.1, 2.6, 0, { paddles: 1 }], ['arcade stick box, 6 button', 13, 8, 4.5, 0, { stick: 1, btn: 6 }], ['arcade stick box, 8 button', 14.5, 8.5, 4.5, 0, { stick: 1, btn: 8 }]],
    build: gamepad }),
  fam({ cat: 'computer/peripherals', title: 'Generic flatbed scanner',
    desc: (v) => `Body with a glass window, front buttons and ports, a hinged lid with two hinges${v.adf ? ' and a sheet feeder with an input tray and an output slot' : ''}, and four feet.`,
    vs: [['letter size', 19.5, 12, 4.1, 0, { adf: 0 }], ['letter size with sheet feeder', 19.5, 13.5, 8, 0, { adf: 1 }], ['legal size', 21.5, 14.4, 4.5, 0, { adf: 0 }], ['A3 size', 25, 18.5, 5.2, 0, { adf: 0 }], ['A3 size with sheet feeder', 25, 19.5, 9.8, 0, { adf: 1 }]],
    build: flatbed }),
  fam({ cat: 'computer/peripherals', title: 'Generic floor-standing copier',
    desc: (v) => `Cabinet with ${v.drawers} paper drawers with pulls, a folded bypass tray, a scan glass under a hinged sheet feeder, a tilted control panel${v.fin ? ' and a side finisher with two output trays' : ''} on casters.`,
    vs: [['two drawers', 24, 26, 41, 0, { drawers: 2 }], ['three drawers', 24, 26, 46, 0, { drawers: 3 }], ['four drawers', 24, 26, 52, 0, { drawers: 4 }], ['three drawers with finisher', 38, 26, 46, 0, { drawers: 3, fin: 1 }], ['four drawers with finisher', 38, 26, 52, 0, { drawers: 4, fin: 1 }]],
    build: copier }),
  fam({ cat: 'computer/peripherals', title: 'Generic external optical drive',
    desc: (v) => `${v.stand ? 'Stand and ' : ''}body with ${v.tray ? 'the disc tray pulled out and a disc on it' : 'a closed tray front with an eject button and a status light'}, a pin-hole release and a rear port with cable.`,
    vs: [['slim portable, closed', 5.6, 5.6, 0.55, 0, { }], ['slim portable, tray open', 5.6, 8.4, 0.55, 0, { tray: 1 }], ['desktop half-height, closed', 5.9, 7.2, 1.7, 0, { }], ['desktop half-height, tray open', 5.9, 10.4, 1.7, 0, { tray: 1 }], ['desktop on tilting stand', 6.2, 7.2, 2.4, 0, { stand: 1 }]],
    build: optical }),
  fam({ cat: 'computer/peripherals', title: 'Generic desktop USB hub',
    desc: (v) => `Low body with ${v.n} USB ports${(v.rows || 1) > 1 ? ' in two rows' : ''}, a status light each, four feet and a rear cable lead${v.power ? ' with a power inlet' : ''}.`,
    vs: [['4 port, bus powered', 3.4, 1.7, 0.7, 0, { n: 4 }], ['7 port, bus powered', 6.1, 1.9, 0.8, 0, { n: 7 }], ['10 port, powered', 8.3, 2.2, 0.9, 0, { n: 10, power: 1 }], ['16 port, powered', 7.3, 3.3, 1.6, 0, { n: 16, rows: 2, power: 1 }]],
    build: usbhub }),
  fam({ cat: 'computer/peripherals', title: 'Generic graphics card',
    desc: (v) => `Card on edge with an I/O bracket with ${v.out} display outputs, ${v.blower ? 'a blower fan and a finned end' : `a shroud with ${v.fans} axial fan${v.fans > 1 ? 's' : ''}`}, a backplate, the slot edge connector and ${v.pwr} top power socket${v.pwr > 1 ? 's' : ''}.`,
    vs: [['low profile, single fan', 6.6, 0.8, 2.7, 0, { fans: 1, out: 2, pwr: 0, blower: 0 }], ['single slot, blower', 10.5, 0.8, 4.4, 0, { blower: 1, out: 3, pwr: 1, fans: 1 }], ['dual slot, two fans', 10.5, 1.6, 4.4, 0, { fans: 2, out: 3, pwr: 1, blower: 0 }], ['triple fan, 2.5 slot', 12.3, 2.0, 5.5, 0, { fans: 3, out: 4, pwr: 2, blower: 0 }], ['triple fan, 3.5 slot', 13.3, 2.8, 5.9, 0, { fans: 3, out: 4, pwr: 3, blower: 0 }], ['dual slot, blower workstation', 10.6, 1.6, 4.4, 0, { blower: 1, out: 4, pwr: 1, fans: 1 }]],
    build: gpu }),
  fam({ cat: 'computer/peripherals', title: 'Generic CPU cooler',
    desc: (v) => v.low ? 'Base block, heatpipes bent to the side, a flat fin stack and a top-blowing fan.' : `Copper base block with ${v.twin ? 'two' : 'one'} fin stack${v.twin ? 's' : ''} on heatpipes, ${v.fans} ${v.fr * 2} mm fan${v.fans > 1 ? 's' : ''} clipped to the stack and a mounting bar.`,
    vs: [['low profile, 70 mm', 3.8, 3.8, 1.7, 0, { low: 1, fans: 1, fr: 30 }], ['tower, 92 mm fan', 4.0, 3.1, 5.6, 0, { fans: 1, fr: 44 }], ['tower, 120 mm fan', 5.0, 4.1, 6.0, 0, { fans: 1, fr: 55 }], ['tower, two 120 mm fans', 5.0, 5.4, 6.1, 0, { fans: 2, fr: 55 }], ['dual tower, two 140 mm fans', 5.9, 6.8, 6.3, 0, { fans: 2, fr: 66, twin: 1 }]],
    build: cooler }),
  fam({ cat: 'computer/peripherals', title: 'Generic motherboard',
    desc: (v) => `Board on a plinth with a socket under a bracket, ${v.dimm} memory slots, ${v.pcie} expansion slots, finned power-stage and chipset heatsinks, power sockets, an I/O port block, a battery cell and standoff screws.`,
    vs: [['mini-ITX, 2 memory slots', 6.7, 1.5, 7.2, 0, { dimm: 2, pcie: 1 }], ['micro-ATX, 4 memory slots', 9.6, 1.6, 10, 0, { dimm: 4, pcie: 4 }], ['ATX, 4 memory slots', 12, 1.7, 10, 0, { dimm: 4, pcie: 7 }], ['ATX, 8 memory slots', 12, 1.7, 10, 0, { dimm: 8, pcie: 7 }], ['extended ATX, 8 memory slots', 12, 1.8, 13.5, 0, { dimm: 8, pcie: 7 }]],
    build: mobo }),
  fam({ cat: 'computer/peripherals', title: 'Generic PC power supply',
    desc: (v) => `Housing with a round fan grille at the front, a rear mains inlet and switch, ${v.modular ? 'six modular cable sockets' : 'a fixed cable exit'}, and a rating label recess.`,
    vs: [['ATX, 140 mm, fixed cables', 5.9, 5.5, 3.4, 0, { modular: 0 }], ['ATX, 160 mm, modular', 6.3, 5.5, 3.4, 0, { modular: 1 }], ['ATX, 180 mm, modular, high output', 7.1, 5.5, 3.4, 0, { modular: 1 }], ['SFX, 100 mm', 3.9, 4.9, 2.5, 0, { modular: 1 }]],
    build: psu }),
  fam({ cat: 'computer/peripherals', title: 'Generic video projector',
    desc: (v) => `Rounded body with a lens barrel and focus ring${v.off ? ' set off-centre' : ''}, front and side vents, top buttons, rear ports and ${v.ceil ? 'a ceiling plate with a drop pole and a bracket' : 'four feet'}.`,
    vs: [['pocket size', 4.2, 4.2, 1.6, 0, { off: 0 }], ['portable, off-centre lens', 9.2, 7.4, 3.6, 0, { off: 1 }], ['classroom, central lens', 13.4, 10.6, 4.5, 0, { off: 0 }], ['classroom, ceiling mounted', 13.4, 10.6, 14.5, 0, { off: 1, ceil: 1 }]],
    build: projector }),
];

const SRV = [
  fam({ cat: 'computer/servers', title: 'Generic multi-node server chassis',
    desc: (v) => `${v.u}U chassis with ${v.nodes} node sleds each carrying ${v.rows * v.cols} hot-swap disk trays with latches and lights, two rear power supplies, rear node panels with ports and rack ears.`,
    vs: [['2U, 4 nodes, 3 small drives each', 19, 30, uh(2), 0, { u: 2, nodes: 4, rows: 1, cols: 3 }], ['2U, 4 nodes, 6 small drives each', 19, 30, uh(2), 0, { u: 2, nodes: 4, rows: 2, cols: 3 }], ['2U, 2 nodes, 12 drives each', 19, 30, uh(2), 0, { u: 2, nodes: 2, rows: 3, cols: 4 }], ['4U, 8 nodes, 3 drives each', 19, 30, uh(4), 0, { u: 4, nodes: 8, rows: 1, cols: 3 }]],
    build: nodechassis }),
  fam({ cat: 'computer/servers', title: 'Generic rack battery module',
    desc: (v) => `${v.u}U chassis with two carry handles, a status display with lights, a rear terminal block, vent slots and rack ears.`,
    vs: [['2U, extended runtime', 19, 24, uh(2), 0, { u: 2 }], ['3U, extended runtime', 19, 26, uh(3), 0, { u: 3 }], ['4U, extended runtime', 19, 28, uh(4), 0, { u: 4 }], ['6U, large runtime', 19, 30, uh(6), 0, { u: 6 }]],
    build: battmod }),
  fam({ cat: 'computer/servers', title: 'Generic vertical rack PDU',
    desc: (v) => `Long body with ${v.n} outlets (${v.n - v.c19} small and ${v.c19} large sockets), ${v.br} breaker switches${v.disp ? ', a current display' : ''}, mounting buttons and a power cord from the bottom.`,
    vs: [['0U, 12 outlets', 1.8, 2.0, 44, 0, { n: 12, c19: 0, br: 2, disp: 0 }], ['0U, 24 outlets', 1.8, 2.0, 60, 0, { n: 24, c19: 0, br: 3, disp: 0 }], ['0U, 24 outlets with display', 1.8, 2.0, 62, 0, { n: 24, c19: 0, br: 3, disp: 1 }], ['0U, 36 outlets, 6 large', 2.0, 2.2, 66, 0, { n: 36, c19: 6, br: 3, disp: 1 }], ['0U, 42 outlets, 6 large', 2.0, 2.2, 74, 0, { n: 42, c19: 6, br: 4, disp: 1 }]],
    build: vpdu }),
  fam({ cat: 'computer/servers', title: 'Generic rack console drawer',
    desc: (v) => `1U chassis with a pull handle, ${v.open ? 'the drawer slid out with a keyboard and trackpad strip and the flat screen raised on its hinge' : 'a closed drawer front'}, rear connectors and rack ears.`,
    vs: [['17 in screen, closed', 19, 28, uh(1), 0, { open: 0 }], ['19 in screen, closed', 19, 30, uh(1), 0, { open: 0 }], ['19 in screen, drawer open', 19, 40, 16.4, 0, { open: 1 }]],
    build: kvmdrawer }),
  fam({ cat: 'computer/servers', title: 'Generic overhead cable ladder',
    desc: 'Two side rails with top and bottom flanges, rungs about 12 in apart and splice plate bolts.',
    vs: [['12 in wide, 5 ft section', 12, 60, 4, 0, {}], ['18 in wide, 5 ft section', 18, 60, 4, 0, {}], ['24 in wide, 5 ft section', 24, 60, 4, 0, {}], ['12 in wide, 10 ft section', 12, 120, 4, 0, {}], ['24 in wide, 10 ft section', 24, 120, 5, 0, {}]],
    build: ladder }),
  fam({ cat: 'computer/servers', title: 'Generic precision cooling unit',
    desc: (v) => `Plinth with ${v.doors} hinged front doors with handles and a recessed display, a vented top grille, a lower air grille, a side service panel and rear connections.`,
    vs: [['floor standing, 10 kW class', 24, 36, 78, 0, { doors: 1 }], ['floor standing, 20 kW class', 34, 36, 78, 0, { doors: 2 }], ['floor standing, 35 kW class', 48, 36, 78, 0, { doors: 2 }], ['floor standing, 60 kW class', 72, 36, 78, 0, { doors: 3 }]],
    build: crah }),
  fam({ cat: 'computer/servers', title: 'Generic gas suppression cylinder',
    desc: 'Base plate, a wall frame, a tall cylinder with a domed top, two clamp straps, a valve block with a gauge and a pull ring, and a discharge pipe.',
    vs: [['40 litre, wall frame', 12, 12, 42, 0, {}], ['80 litre, wall frame', 14, 14, 56, 0, {}], ['120 litre, wall frame', 16, 16, 64, 0, {}], ['180 litre, wall frame', 18, 18, 72, 0, {}]],
    build: cylgas }),
  fam({ cat: 'computer/servers', title: 'Generic containerised data module',
    desc: (v) => `Steel shell with vertical corrugations, corner castings, a double end door with locking bars, a personnel door${v.roof ? ` and ${v.roof} roof cooling units with fans` : ''}${v.bank ? ' and a end cooling bank with fans' : ''}.`,
    vs: [['20 ft, end cooling bank', 96, 240, 102, 0, { bank: 1 }], ['40 ft, end cooling bank', 96, 480, 102, 0, { bank: 1 }], ['40 ft, roof coolers', 96, 480, 112, 0, { roof: 4 }], ['20 ft, roof coolers', 96, 240, 112, 0, { roof: 2 }]],
    build: dcmodule }),
  fam({ cat: 'computer/servers', title: 'Generic rack fibre patch drawer',
    desc: (v) => `${v.u}U sliding drawer with ${v.cass * v.u} cassettes of six fibre ports each, two pull handles, a rear cable entry and rack ears.`,
    vs: [['1U, 24 fibre ports', 19, 10, uh(1), 0, { u: 1, cass: 4 }], ['1U, 48 fibre ports', 19, 10, uh(1), 0, { u: 1, cass: 8 }], ['2U, 96 fibre ports', 19, 12, uh(2), 0, { u: 2, cass: 8 }], ['4U, 144 fibre ports', 19, 14, uh(4), 0, { u: 4, cass: 6 }]],
    build: fibretray }),
  fam({ cat: 'computer/servers', title: 'Generic rack enterprise router',
    desc: (v) => `${v.u}U chassis with ${v.mod ? `${v.slots} module slots each with ports and a release latch and a four-fan tray` : 'a row of eight SFP cages, copper ports, a console jack and lights'}, rear power supplies and rack ears.`,
    vs: [['1U fixed, 8 cages', 19, 16, uh(1), 0, { u: 1, mod: 0 }], ['2U, 3 module slots', 19, 18, uh(2), 0, { u: 2, mod: 1, slots: 3 }], ['3U, 4 module slots', 19, 20, uh(3), 0, { u: 3, mod: 1, slots: 4 }], ['4U, 6 module slots', 19, 22, uh(4), 0, { u: 4, mod: 1, slots: 6 }]],
    build: erouter }),
  fam({ cat: 'computer/servers', title: 'Generic in-rack air conditioner',
    desc: (v) => `${v.u}U cabinet with a louvred intake, fans, a display with status lights, a rear condensate duct and rack ears.`,
    vs: [['2U, spot cooling', 19, 24, uh(2), 0, { u: 2 }], ['3U, spot cooling', 19, 26, uh(3), 0, { u: 3 }], ['4U, spot cooling', 19, 28, uh(4), 0, { u: 4 }]],
    build: rackac }),
  fam({ cat: 'computer/servers', title: 'Generic accelerator server',
    desc: (v) => `${v.u}U chassis with ${v.drv} drive trays, a wall of ${v.fans} large fans, two latch handles, a row of ${v.gpu} rear accelerator-card brackets, rear power supplies and rack ears.`,
    vs: [['4U, 8 accelerator cards', 19, 32, uh(4), 0, { u: 4, drv: 8, fans: 5, gpu: 8 }], ['5U, 8 accelerator cards', 19, 34, uh(5), 0, { u: 5, drv: 8, fans: 5, gpu: 8 }], ['8U, 10 accelerator cards', 19, 36, uh(8), 0, { u: 8, drv: 10, fans: 6, gpu: 10 }]],
    build: gpusrv }),
  fam({ cat: 'computer/servers', title: 'Generic top-loading drive enclosure',
    desc: (v) => `${v.u}U chassis with a lid grid of ${v.rows * v.cols} top-loading disk trays with pull tabs, front latches, status lights, a rear cable arm and rack ears.`,
    vs: [['4U, 60 drive trays', 19, 40, uh(4), 0, { u: 4, rows: 5, cols: 12 }], ['4U, 90 drive trays', 19, 42, uh(4), 0, { u: 4, rows: 6, cols: 15 }], ['5U, 84 drive trays', 19, 40, uh(5), 0, { u: 5, rows: 6, cols: 14 }]],
    build: toploader }),
];

const NET = [
  fam({ cat: 'computer/network', title: 'Generic outdoor wireless access point',
    desc: 'Sealed weather-resistant access point drawn in one of three outdoor housings.',
    vs: [['sealed dome', 8.5, 8.5, 5.5, 0, { kind: 'dome' }], ['directional panel', 9.5, 3.4, 9.5, 0, { kind: 'panel' }], ['box with 2 antennas', 9, 4.4, 12, 0, { kind: 'box', ant: 2 }], ['box with 4 antennas', 12, 4.4, 12, 0, { kind: 'box', ant: 4 }]],
    build: oap }),
  fam({ cat: 'computer/network', title: 'Generic optical transceiver',
    desc: (v) => `Metal housing with a ${v.kind === 'rj45' ? 'copper jack' : v.kind === 'dac' ? 'cable boot with a short cable' : v.kind === 'qsfp' ? 'multi-fibre optical port' : 'pair of optical ports'}, a latch bail and a rear edge connector.`,
    vs: [['small form factor, duplex fibre', 0.55, 2.2, 0.33, 0, { kind: 'lc' }], ['small form factor, copper', 0.55, 2.2, 0.33, 0, { kind: 'rj45' }], ['quad form factor, multi-fibre', 0.75, 2.8, 0.33, 0, { kind: 'qsfp' }], ['small form factor, direct-attach cable', 0.55, 4.5, 0.33, 0, { kind: 'dac' }]],
    build: sfp }),
  fam({ cat: 'computer/network', title: 'Generic fibre media converter',
    desc: (v) => v.kind === 'rack' ? `${v.u}U chassis with ${v.slots} converter cards each with an optical and a copper port, lights and rack ears.` : v.kind === 'din' ? 'Narrow metal case with terminal blocks above and below, a port window on the front, status lights and a rear rail clip.' : 'Small rounded box with an optical cage and a copper jack at the front, lights, a power inlet at the back and four feet.',
    vs: [['desktop', 3.5, 3.8, 1.1, 0, { kind: 'desk' }], ['DIN rail', 1.6, 4.0, 4.6, 0, { kind: 'din' }], ['rack chassis, 14 cards', 19, 12, uh(2), 0, { kind: 'rack', u: 2, slots: 14 }]],
    build: mconv }),
  fam({ cat: 'computer/network', title: 'Generic punch-down backboard',
    desc: (v) => `Plywood backboard with blocks in rows, ${v.blk}-style, label strips, cable rings below each block and four screw heads.`,
    vs: [['66 style, 2 rows', 24, 1.8, 30, 0, { blk: 66, rows: 2 }], ['66 style, 4 rows', 36, 1.8, 54, 0, { blk: 66, rows: 4 }], ['110 style, 2 rows', 30, 1.8, 32, 0, { blk: 110, rows: 2 }], ['110 style, 5 rows', 48, 1.8, 72, 0, { blk: 110, rows: 5 }]],
    build: punchboard }),
  fam({ cat: 'computer/network', title: 'Generic satellite terminal',
    desc: (v) => v.flat ? 'Flat panel terminal on a tilt head, a round mast, a plate base with four anchor bolt heads and a cable.' : 'Conical dish with a rim, a feed arm with a receiver box, a rear hub and tilt bracket, a round mast with a brace and a plate base.',
    vs: [['dish, 30 in', 30, 26, 48, 0, { r: 380 }], ['dish, 48 in', 48, 36, 68, 0, { r: 610 }], ['dish, 72 in', 72, 46, 98, 0, { r: 915 }], ['flat panel', 22, 12, 40, 0, { r: 280, flat: 1 }]],
    build: vsat }),
  fam({ cat: 'computer/network', title: 'Generic optical network terminal',
    desc: (v) => v.kind === 'outdoor' ? 'Weather box with a gasketed hinged door on two hinges, a latch with a lock tab, a label window, three cable glands underneath and two mounting tabs.' : `Rounded wall box with a hinged fibre cover, status lights, ${v.lan} network ports, a power jack and a rear wall plate.`,
    vs: [['indoor, 1 port', 4.8, 1.4, 5.6, 0, { kind: 'in', lan: 1 }], ['indoor, 4 ports', 6.4, 1.6, 7, 0, { kind: 'in', lan: 4 }], ['outdoor box', 10, 5, 12, 0, { kind: 'outdoor', lan: 4 }]],
    build: ont }),
  fam({ cat: 'computer/network', title: 'Generic serial console server',
    desc: (v) => `1U chassis with ${v.ports} console ports in ${v.rows} row${v.rows > 1 ? 's' : ''} with lights, two network jacks, a reset switch, rear power inlets and rack ears.`,
    vs: [['1U, 8 ports', 19, 8, uh(1), 0, { ports: 8, rows: 1 }], ['1U, 16 ports', 19, 9, uh(1), 0, { ports: 16, rows: 2 }], ['1U, 32 ports', 19, 10, uh(1), 0, { ports: 32, rows: 2 }], ['1U, 48 ports', 19, 11, uh(1), 0, { ports: 48, rows: 2 }]],
    build: console1u }),
  fam({ cat: 'computer/network', title: 'Generic swing-out wall rack',
    desc: (v) => `Fixed wall frame with cross bars, a hinged ${v.u}U equipment frame with threaded rack rails, a glass door with a lock, side vent slots and two hinge barrels.`,
    vs: [['6U', 21, 22, 15.5, 0, { u: 6 }], ['9U', 21, 22, 22.5, 0, { u: 9 }], ['12U', 21, 22, 29.5, 0, { u: 12 }], ['15U', 21, 24, 36.5, 0, { u: 15 }], ['18U', 21, 24, 43.5, 0, { u: 18 }]],
    build: swingrack }),
  fam({ cat: 'computer/network', title: 'Generic network cable box and reel',
    desc: (v) => v.kind === 'box' ? 'Corrugated carton with a hinged top, a round payout hole with a cable end, a label and a handle cut-out.' : `Two ${v.kind === 'wood' ? 'wooden' : v.kind === 'drum' ? 'steel' : 'moulded plastic'} flanges with an arbor hole and bolt holes, a core and the wound cable layer between them.`,
    vs: [['pull box, 1000 ft', 17, 9.5, 11, 0, { kind: 'box' }], ['plastic reel, 1000 ft', 9, 16, 16, 0, { kind: 'plastic' }], ['wooden reel, 5000 ft', 18, 28, 28, 0, { kind: 'wood' }], ['steel drum reel, 10000 ft', 22, 36, 36, 0, { kind: 'drum' }]],
    build: cablereel }),
  fam({ cat: 'computer/network', title: 'Generic video conference bar',
    desc: (v) => v.cart ? 'Wheeled base with four casters, a pole, a flat screen, a camera bar on a shelf with a lens and a speaker grille, and a small rack box on the pole.' : `Rounded bar with a camera lens and a light, two speaker grilles, a row of microphone holes and ${v.stand ? 'a table stand with a hinge' : 'a rear wall bracket plate'}.`,
    vs: [['22 in bar, table stand', 22, 5, 3.8, 0, { stand: 1 }], ['36 in bar, wall mount', 36, 3.6, 4.2, 0, { stand: 0 }], ['45 in bar, wall mount', 45, 4, 4.4, 0, { stand: 0 }], ['rolling cart, 55 in screen', 50, 28, 70, 0, { cart: 1 }]],
    build: vcbar }),
  fam({ cat: 'computer/network', title: 'Generic hospitality wall access point',
    desc: (v) => `Low plate with a bevelled cover, a status light, a round antenna window, ${v.ports} network port${v.ports > 1 ? 's' : ''} on the bottom edge${v.phone ? ' and a phone jack' : ''}, and a rear wall bracket.`,
    vs: [['2 ports', 6.3, 1.3, 3.3, 0, { ports: 2 }], ['4 ports', 6.3, 1.3, 3.3, 0, { ports: 4 }], ['4 ports with phone jack', 6.3, 1.3, 3.3, 0, { ports: 4, phone: 1 }]],
    build: wallap }),
];

export default [...DESK, ...PER, ...SRV, ...NET];
