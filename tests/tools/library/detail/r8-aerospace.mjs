/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, aerospace: more pad structures and stages, spacecraft hardware, airframe parts and ground equipment. Original geometry; generic scale shapes, no particular vehicle, programme or maker. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;

// ------------------------------------------------------------------------------------------ helpers
const add3 = (p, u, s) => [p[0] + u[0] * s, p[1] + u[1] * s, p[2] + u[2] * s];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = (u) => { const l = m.hypot(...u) || 1; return [u[0] / l, u[1] / l, u[2] / l]; };
/** two unit vectors perpendicular to u */
function basis(u) { const e1 = unit(m.abs(u[2]) > 0.95 ? cross(u, [1, 0, 0]) : cross(u, [0, 0, 1])); return [e1, unit(cross(u, e1))]; }
/** a flat convex polygon of 3D points, thickened by t along n */
function plate3(a, pts, n, t) {
  const h = t / 2, A = pts.map((p) => add3(p, n, -h)), B = pts.map((p) => add3(p, n, h)), k = pts.length;
  for (let i = 1; i < k - 1; i++) a.t.push([A[0], A[i + 1], A[i]], [B[0], B[i], B[i + 1]]);
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; a.t.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]); }
}
/** extrude a polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** extrude a polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** a closed ring (loop) of small tube around axis u at c */
function ring3(a, c, u, r, tr, seg = 24) {
  const [e1, e2] = basis(u), pts = [];
  for (let i = 0; i <= seg; i++) { const g = (i / seg) * PI * 2; pts.push(add3(add3(c, e1, m.cos(g) * r), e2, m.sin(g) * r)); }
  a.tube(pts, pts.map(() => tr), 5);
}
/** a solid dish: bowl profile along u from c, radius R, depth dp; with rim ring, three feed struts and a feed horn */
function dish(a, c, u, R, dp, feedLen, seg = 22) {
  const pts = [], rads = [], N = 7;
  for (let i = 0; i <= N; i++) { const f = i / N; pts.push(add3(c, u, dp * f)); rads.push(R * m.sqrt(0.1 + 0.9 * f)); }
  a.tube(pts, rads, seg);
  const top = add3(c, u, dp), [e1, e2] = basis(u), fp = add3(c, u, dp + feedLen);
  ring3(a, top, u, R, R * 0.025, seg);
  for (let i = 0; i < 3; i++) { const g = (i / 3) * PI * 2 + 0.5, q = add3(add3(top, e1, m.cos(g) * R * 0.97), e2, m.sin(g) * R * 0.97); a.tube([q, fp], [R * 0.012, R * 0.012], 4); }
  a.tube([add3(fp, u, -R * 0.12), add3(fp, u, R * 0.08)], [R * 0.06, R * 0.1], 8);
}
/** a bell nozzle from a throat at zTop down to the exit at zTop-h */
function bell(a, cx, cy, zTop, h, rt, re, seg = 14) {
  const N = 6, pts = [], rads = [];
  for (let i = 0; i <= N; i++) { const f = i / N; pts.push([cx, cy, zTop - h * f]); rads.push(rt + (re - rt) * m.pow(f, 0.55)); }
  a.tube(pts, rads, seg); a.cyl(cx, cy, zTop - 1, zTop + h * 0.18, rt * 1.5, seg); a.cyl(cx, cy, zTop - h, zTop - h + h * 0.04, re * 1.06, seg);
}
/** a tangent-ogive style nose from z0 (radius R) to z1 (tip) */
function ogive(a, cx, cy, z0, z1, R, seg = 20) {
  const N = 8, pts = [], rads = [];
  for (let i = 0; i <= N; i++) { const f = i / N; pts.push([cx, cy, z0 + (z1 - z0) * f]); rads.push(m.max(R * m.pow(1 - f * f, 0.6), R * 0.05)); }
  a.tube(pts, rads, seg);
}
function band(a, cx, cy, z, r, h = 40, seg = 24) { a.cyl(cx, cy, z - h / 2, z + h / 2, r, seg); }
/** a solar panel in the X-Z plane at y, with cell strips */
function panel(a, x0, x1, y, z0, z1, cols, rows, t = 18) {
  a.box(x0, y - t / 2, z0, x1, y + t / 2, z1);
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; a.box(x - 3, y - t / 2 - 2, z0, x + 3, y + t / 2 + 2, z1); }
  for (let j = 1; j < rows; j++) { const z = z0 + ((z1 - z0) * j) / rows; a.box(x0, y - t / 2 - 2, z - 3, x1, y + t / 2 + 2, z + 3); }
}
function whl(a, x, y, r, w, zc) {
  a.xcyl(x - w / 2, x + w / 2, y, zc, r, 16); a.xcyl(x - w / 2 - 6, x + w / 2 + 6, y, zc, r * 0.42, 10);
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
/** cross braces on an x-z plane (y fixed) and a y-z plane (x fixed) */
function braceXZ(a, x0, x1, y, z0, z1, t = 10) { a.tube([[x0, y, z0], [x1, y, z1]], [t, t], 4); a.tube([[x1, y, z0], [x0, y, z1]], [t, t], 4); }
function braceYZ(a, x, y0, y1, z0, z1, t = 10) { a.tube([[x, y0, z0], [x, y1, z1]], [t, t], 4); a.tube([[x, y1, z0], [x, y0, z1]], [t, t], 4); }
/** a square lattice tower: four legs from half-width h0 at z0 to h1 at z1, ties and cross braces at each of n levels */
function lattice(a, cx, cy, z0, z1, h0, h1, n, t) {
  const hw = (z) => h0 + (h1 - h0) * ((z - z0) / (z1 - z0));
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.tube([[cx + sx * h0, cy + sy * h0, z0], [cx + sx * h1, cy + sy * h1, z1]], [t * 1.4, t * 1.4], 6);
  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n, h = hw(z);
    if (i > 0 && i < n) a.tube([[cx - h, cy - h, z], [cx + h, cy - h, z], [cx + h, cy + h, z], [cx - h, cy + h, z], [cx - h, cy - h, z]], Array(5).fill(t), 4);
    if (i < n) { const zb = z + (z1 - z0) / n, hb = hw(zb); braceXZ(a, cx - h, cx + hb, cy - h, z, zb, t * 0.8); braceXZ(a, cx - h, cx + hb, cy + h, z, zb, t * 0.8); braceYZ(a, cx - h, cy - h, cy + hb, z, zb, t * 0.8); braceYZ(a, cx + h, cy - h, cy + hb, z, zb, t * 0.8); }
  }
}
/** guard rail around a rectangle at height z: posts and two rails */
function guard(a, x0, y0, x1, y1, z, h = 1050, r = 14) {
  const P = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  for (const k of [h, h * 0.5]) a.tube(P.map(([x, y]) => [x, y, z + k]), Array(5).fill(r * 0.8), 4);
  for (const [x, y] of P.slice(0, 4)) a.tube([[x, y, z], [x, y, z + h]], [r, r], 5);
}

/** a cradle under a round body whose axis runs along x (saddle at x, width w) or along y: strips cut to the body curve */
function saddleX(a, x, w, R, zc, cy, zbase, n = 12) {
  for (let k = 0; k < n; k++) { const y0 = cy - R + (2 * R * k) / n, y1 = cy - R + (2 * R * (k + 1)) / n, ym = (y0 + y1) / 2 - cy, zb = zc - m.sqrt(m.max(R * R - ym * ym, 0)) - 4; a.box(x - w / 2, y0, zbase, x + w / 2, y1, m.max(zb, zbase + 20)); }
}
function saddleY(a, y, w, R, zc, cx, zbase, n = 12) {
  for (let k = 0; k < n; k++) { const x0 = cx - R + (2 * R * k) / n, x1 = cx - R + (2 * R * (k + 1)) / n, xm = (x0 + x1) / 2 - cx, zb = zc - m.sqrt(m.max(R * R - xm * xm, 0)) - 4; a.box(x0, y - w / 2, zbase, x1, y + w / 2, m.max(zb, zbase + 20)); }
}
/** a thin shell around the y axis through stations [y, r] (open ends), both faces drawn */
function shellY(a, cx, zc, st, seg = 24, t = 6) {
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < seg; k++) {
    const g0 = (k / seg) * PI * 2, g1 = ((k + 1) / seg) * PI * 2, P = (s, g, d) => [cx + m.cos(g) * (s[1] + d), s[0], zc + m.sin(g) * (s[1] + d)];
    for (const d of [0, -t]) a.t.push([P(st[i], g0, d), P(st[i + 1], g0, d), P(st[i + 1], g1, d)], [P(st[i], g0, d), P(st[i + 1], g1, d), P(st[i], g1, d)], [P(st[i], g0, d), P(st[i + 1], g1, d), P(st[i + 1], g0, d)], [P(st[i], g0, d), P(st[i], g1, d), P(st[i + 1], g1, d)]);
  }
}
/** a plate from 3D points, normal taken from the first three points */
function plateN(a, pts, t) { plate3(a, pts, unit(cross([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]])), t); }
/** a bare or cowled turbofan along y from y0 (front, negative) toward the back: fan face, spinner, blades, cases and a nozzle */
function turbofan(a, cx, zc, y0, Rf, L, cowl) {
  const Ro = Rf * (cowl ? 1.3 : 1.1), y1 = y0 + L, ci = y0 + L * 0.14;
  shellY(a, cx, zc, [[y0, Rf * 1.02], [y0 + L * 0.06, Rf * 1.0], [ci, Rf * 1.0]], 28, Rf * 0.03);
  ring3(a, [cx, y0 + 4, zc], [0, 1, 0], Rf * (cowl ? 1.12 : 1.04), Rf * (cowl ? 0.08 : 0.04), 28);
  a.tube([[cx, ci, zc], [cx, ci + L * 0.34, zc], [cx, ci + L * 0.62, zc], [cx, y1 - L * 0.08, zc]], [Ro, Ro * (cowl ? 0.96 : 0.9), Ro * (cowl ? 0.82 : 0.72), Rf * 0.52], 30);
  a.tube([[cx, ci, zc], [cx, y1 + L * 0.12, zc]], [Rf * 0.12, Rf * 0.16], 10);
  a.tube([[cx, y1 - L * 0.1, zc], [cx, y1 + L * 0.12, zc]], [Rf * 0.46, Rf * 0.1], 16); ring3(a, [cx, y1 - L * 0.09, zc], [0, 1, 0], Rf * 0.5, Rf * 0.03, 20);
  a.tube([[cx, ci - 4, zc], [cx, y0 + L * 0.075, zc]], [Rf * 0.34, Rf * 0.03], 14);
  for (let k = 0; k < 18; k++) { const g = (k / 18) * PI * 2, d = [m.cos(g), 0, m.sin(g)], tg = [-m.sin(g), 0, m.cos(g)], P = (r, y, tt) => [cx + d[0] * r + tg[0] * tt, y, zc + d[2] * r + tg[2] * tt];
    plateN(a, [P(Rf * 0.3, ci - L * 0.02, 0), P(Rf * 0.98, ci - L * 0.06, Rf * 0.12), P(Rf * 0.98, ci - L * 0.11, Rf * 0.2), P(Rf * 0.3, ci - L * 0.07, Rf * 0.03)], Rf * 0.012 + 3); }
  for (const sg of [-1, 1]) a.tube([[cx, ci + L * 0.1, zc], [cx + sg * Rf * 0.4, ci + L * 0.1, zc + sg * 0 - Rf * 0.4], [cx + sg * Rf * 0.4, ci + L * 0.3, zc - Rf * 0.4]], [Rf * 0.012, Rf * 0.012, Rf * 0.012], 4);
  if (!cowl) { a.box(cx + Ro * 0.85, ci + L * 0.1, zc - Rf * 0.2, cx + Ro * 1.15, ci + L * 0.38, zc + Rf * 0.2); a.tube([[cx + Ro * 1.15, ci + L * 0.2, zc], [cx + Ro * 0.85, ci + L * 0.55, zc + Rf * 0.25]], [Rf * 0.025, Rf * 0.025], 5); }
}
const FAMS = [
  // ===================================================== launch =====================================================
  fam({ cat: 'aerospace/launch', title: 'Generic engine cluster thrust frame on a build stand',
    desc: (v) => `Rocket engine cluster of ${v.n} bell nozzles hung from a round thrust plate: ${v.cen ? 'one centre engine and ' : ''}${v.k} engines on a ring, a pump dome and nozzle band on each, struts to a top thrust ring, and a four-post build stand with a braced base ring.`,
    vs: [[3, 16], [4, 20], [5, 24], [6, 20], [7, 28], [9, 22]].map(([n, dia]) => {
      const rb = (dia / 2) * IN, cen = [5, 7, 9].includes(n), k = cen ? n - 1 : n, Rr = rb * 1.2 / m.sin(PI / k), Rp = Rr + rb * 1.2, hb = rb * 3, zp = 350 + hb, zt = zp + 120 + rb * 1.8, H = zt + 160, W = 2 * Rp + 520;
      return [`${n} engines, ${dia} in nozzle exit`, W / IN, W / IN, H / IN, 0, { n, cen, k, rb, Rr, Rp, hb, zp, zt }]; }),
    build: (a, v) => {
      const { cen, k, rb, Rr, Rp, hb, zp, zt } = v, cx = a.cx, cy = a.cy, z = a.Z0, eng = []; if (cen) eng.push([0, 0]);
      for (let i = 0; i < k; i++) { const g = (i / k) * 2 * PI + PI / k; eng.push([m.cos(g) * Rr, m.sin(g) * Rr]); }
      a.cyl(cx, cy, z + zp, z + zp + 120, Rp, 36);
      for (const [dx, dy] of eng) {
        bell(a, cx + dx, cy + dy, z + zp, hb, rb * 0.32, rb, 16); a.cyl(cx + dx, cy + dy, z + zp + 120, z + zp + 120 + rb * 0.9, rb * 0.42, 14); a.ell(cx + dx, cy + dy, z + zp + 120 + rb * 0.9, rb * 0.42, rb * 0.42, rb * 0.3, 12, 6);
        ring3(a, [cx + dx, cy + dy, z + zp - hb * 0.45], [0, 0, 1], rb * 0.62, rb * 0.03, 16);
        const g = m.atan2(dy, dx); a.tube([[cx + dx, cy + dy, z + zp + 120 + rb * 0.9], [cx + m.cos(g) * Rp * 0.85, cy + m.sin(g) * Rp * 0.85, z + zt]], [rb * 0.07, rb * 0.07], 5);
      }
      ring3(a, [cx, cy, z + zt], [0, 0, 1], Rp * 0.85, rb * 0.09, 32);
      const pp = [];
      for (let i = 0; i < 4; i++) { const g = i * PI / 2 + PI / 4, px = cx + m.cos(g) * (Rp - 60), py = cy + m.sin(g) * (Rp - 60); pp.push([px, py, z + 170]); a.box(px - 220, py - 220, z, px + 220, py + 220, z + 60); a.tube([[px, py, z + 60], [px, py, z + zp]], [70, 70], 8); a.rect(px - 220, py - 220, px + 220, py + 220, 'EQUIP-DETAIL'); }
      a.tube([...pp, pp[0]], Array(5).fill(45), 6); a.tube([[pp[0][0], pp[0][1], z + 170], [pp[2][0], pp[2][1], z + zp * 0.6]], [30, 30], 5); a.tube([[pp[1][0], pp[1][1], z + 170], [pp[3][0], pp[3][1], z + zp * 0.6]], [30, 30], 5);
      a.circ(cx, cy, Rp, 'EQUIP'); for (const [dx, dy] of eng) { a.circ(cx + dx, cy + dy, rb, 'EQUIP-DETAIL'); a.circ(cx + dx, cy + dy, rb * 0.32, 'EQUIP-DETAIL'); } a.outline('EQUIP-HIDDEN');
      a.log('Added the thrust plate, the engine bells with throat bands and pump domes, the top thrust ring with struts and the four-post build stand with a braced base ring (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/launch', title: 'Generic horizontal propellant bullet tank on saddles',
    desc: (v) => `Pad storage tank, ${v.dia} ft across and ${v.len} ft long between dished heads, lying on two concrete-footed saddles: weld bands, a top manway with bolted cover, relief valve and vent stack, a bottom drain line with a flanged end, and a caged-style side ladder with two ties.`,
    vs: [[4, 14], [6, 22], [8, 30], [10, 38], [12, 46], [14, 54]].map(([dia, len]) => { const R = dia * 152.4; return [`${dia} ft by ${len} ft`, len * 12 + dia * 12 * 0.8 + 24, (2 * R + 560) / IN, (600 + 2 * R + 500) / IN, 0, { dia, len }]; }),
    build: (a, v) => {
      const R = v.dia * 152.4, Lc = v.len * 12 * IN, cx = a.cx, cy = a.cy, x0 = cx - Lc / 2, x1 = cx + Lc / 2, z = a.Z0, zc = z + 600 + R;
      a.xcyl(x0, x1, cy, zc, R, 30); a.ell(x0, cy, zc, R * 0.38, R, R, 12, 8); a.ell(x1, cy, zc, R * 0.38, R, R, 12, 8);
      for (const f of [0.25, 0.5, 0.75]) a.xcyl(x0 + Lc * f - 25, x0 + Lc * f + 25, cy, zc, R * 1.012, 30);
      for (const sx of [x0 + Lc * 0.18, x1 - Lc * 0.18]) { a.box(sx - R * 0.3, cy - R * 1.05, z, sx + R * 0.3, cy + R * 1.05, z + 90); saddleX(a, sx, R * 0.24, R, zc, cy, z + 90, 14); a.rect(sx - R * 0.12, cy - R * 1.05, sx + R * 0.12, cy + R * 1.05, 'EQUIP-DETAIL'); }
      a.cyl(cx, cy, zc + R - 8, zc + R + 230, R * 0.17, 18); a.cyl(cx, cy, zc + R + 230, zc + R + 270, R * 0.2, 18); for (let i = 0; i < 8; i++) { const g = i * PI / 4; a.cyl(cx + m.cos(g) * R * 0.185, cy + m.sin(g) * R * 0.185, zc + R + 270, zc + R + 300, 12, 6); }
      const rx = x0 + Lc * 0.3; a.cyl(rx, cy, zc + R - 6, zc + R + 330, R * 0.055, 12); a.cyl(rx, cy, zc + R + 330, zc + R + 366, R * 0.08, 12); a.cone(rx, cy, zc + R + 366, zc + R + 460, R * 0.06, R * 0.03, 12);
      const vx = x1 - Lc * 0.25; a.tube([[vx, cy, zc + R - 6], [vx, cy, zc + R + 380], [vx + 190, cy, zc + R + 440]], [R * 0.045, R * 0.045, R * 0.045], 10); a.cyl(vx, cy, zc + R + 330, zc + R + 366, R * 0.07, 12);
      a.tube([[cx, cy, zc - R + 10], [cx, cy, z + 250], [cx, cy + R * 0.9, z + 250]], [R * 0.045, R * 0.045, R * 0.045], 10); a.cyl(cx, cy + R * 0.9, z + 250 - R * 0.07, z + 250 + R * 0.07, R * 0.075, 12); a.xcyl(cx - R * 0.07, cx + R * 0.07, cy + R * 0.9, z + 250, R * 0.075, 12);
      const lx = cx + Lc * 0.12, ly = cy - R - 130; for (const o of [-170, 170]) a.tube([[lx + o, ly, z], [lx + o, ly, zc + R * 0.8]], [14, 14], 5);
      for (let t = z + 280; t < zc + R * 0.75; t += 300) a.tube([[lx - 170, ly, t], [lx + 170, ly, t]], [8, 8], 4);
      for (const o of [-170, 170]) a.tube([[lx + o, ly, zc], [lx + o, cy - R + 8, zc]], [10, 10], 4);
      a.rect(x0 - R * 0.38, cy - R, x1 + R * 0.38, cy + R, 'EQUIP'); a.ellp(x0, cy, R * 0.38, R, 'EQUIP-DETAIL'); a.ellp(x1, cy, R * 0.38, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.17, 'EQUIP-DETAIL'); a.circ(rx, cy, R * 0.055, 'EQUIP-DETAIL'); a.circ(vx, cy, R * 0.045, 'EQUIP-DETAIL'); a.rect(lx - 190, ly - 20, lx + 190, ly + 20, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the cylindrical shell with dished heads and weld bands, two footed saddles, the manway, relief valve, vent stack, drain line and the side ladder with ties (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/launch', title: 'Generic launch pad flame deflector in a trench',
    desc: (v) => `Concrete flame trench ${v.ft} ft wide with a steel deflector wedge: an inverted-V steel ramp on the trench floor, water-cooling pipes along both slopes, a ridge header with spray heads, wall-top coping beams and a feed riser at the back wall.`,
    vs: [30, 40, 50, 60, 70, 80].map((ft) => [`${ft} ft wide trench`, ft * 12, ft * 12 * 1.5, ft * 12 * 0.5, 0, { ft }]),
    build: (a, v) => {
      const W = a.W, D = a.D, H = a.H, cx = a.cx, z = a.Z0, wt = W * 0.09, Wi = W * 0.36, Hd = H * 0.62, y0 = a.YF + D * 0.2, y1 = a.YB - D * 0.12, z0 = z + 250;
      a.box(a.X0, a.YF, z, a.X1, a.YB, z0); a.box(a.X0, a.YF, z0, a.X0 + wt, a.YB, z + H * 0.85); a.box(a.X1 - wt, a.YF, z0, a.X1, a.YB, z + H * 0.85);
      a.box(a.X0 - 0, a.YF, z + H * 0.85, a.X0 + wt * 1.25, a.YB, z + H * 0.93); a.box(a.X1 - wt * 1.25, a.YF, z + H * 0.85, a.X1, a.YB, z + H * 0.93);
      prismY(a, [[cx - Wi, z0], [cx, z0 + Hd], [cx + Wi, z0]], y0, y1);
      prismY(a, [[cx - Wi * 1.06, z0], [cx - Wi * 1.06, z0 + 90], [cx, z0 + Hd + 90], [cx + Wi * 1.06, z0 + 90], [cx + Wi * 1.06, z0]], y0 + 160, y1 - 160);
      for (const s of [-1, 1]) for (let j = 1; j <= 6; j++) { const t = j / 7; a.tube([[cx + s * Wi * t * 0.98, y0 + 40, z0 + Hd * (1 - t) + 120], [cx + s * Wi * t * 0.98, y1 - 40, z0 + Hd * (1 - t) + 120]], [26, 26], 6); }
      a.tube([[cx, y0 - 140, z0 + Hd + 220], [cx, y1, z0 + Hd + 220]], [48, 48], 8);
      for (let j = 0; j < 7; j++) { const yy = y0 + ((y1 - y0 - 200) * j) / 6 + 100; a.cone(cx, yy, z0 + Hd + 220, z0 + Hd + 380, 28, 12, 8); }
      a.cyl(a.X0 + wt + 380, y1 + 200, z0, z0 + Hd + 220, 70, 10); a.tube([[a.X0 + wt + 380, y1 + 200, z0 + Hd + 220], [cx, y1 + 200, z0 + Hd + 220], [cx, y1 - 40, z0 + Hd + 220]], [60, 55, 48], 8);
      a.rect(a.X0, a.YF, a.X1, a.YB, 'EQUIP'); a.rect(a.X0 + wt, a.YF, a.X1 - wt, a.YB, 'EQUIP-DETAIL'); a.rect(cx - Wi, y0, cx + Wi, y1, 'EQUIP-DETAIL'); a.line(cx, y0, cx, y1, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) for (let j = 1; j <= 6; j++) a.line(cx + s * Wi * (j / 7), y0, cx + s * Wi * (j / 7), y1, 'EQUIP-HIDDEN');
      a.log('Added the trench floor, walls and coping beams, the inverted-V steel deflector with plates, cooling pipes, the ridge header with spray heads and the feed riser (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/launch', title: 'Generic reusable booster stage with grid fins and landing legs',
    desc: (v) => `Reusable first stage ${v.dia} ft across standing on a pad: tube body with an interstage band, a domed top cap, four lattice grid fins near the top, four hinged landing legs on struts ending in foot pads, and a small cluster of engine bells under the tail.`,
    vs: [7, 10, 12, 14].map((dia) => { const R = dia * 152.4, Hs = R * 18, zb = 160 + R * 0.6, H = zb + Hs + R * 0.9, W = 2 * R * 1.85; return [`${dia} ft stage`, W / IN, W / IN, H / IN, 0, { dia, R, Hs, zb }]; }),
    build: (a, v) => {
      const { R, Hs, zb } = v, cx = a.cx, cy = a.cy, z = a.Z0, zt = z + zb + Hs;
      a.cyl(cx, cy, z, z + 160, R * 1.7, 40); a.tube([[cx, cy, z + zb], [cx, cy, z + zb + Hs * 0.5], [cx, cy, zt]], [R, R, R], 30);
      a.tube([[cx, cy, zt], [cx, cy, zt + R * 0.3], [cx, cy, zt + R * 0.6]], [R, R * 0.85, R * 0.5], 24); a.ell(cx, cy, zt + R * 0.6, R * 0.5, R * 0.5, R * 0.3, 16, 6);
      band(a, cx, cy, z + zb + Hs * 0.8, R * 1.015, 160, 30); band(a, cx, cy, z + zb + Hs * 0.2, R * 1.012, 60, 30); band(a, cx, cy, z + zb + Hs * 0.5, R * 1.012, 40, 30);
      for (const [dx, dy] of [[0, 0], [R * 0.42, 0], [-R * 0.21, R * 0.36], [-R * 0.21, -R * 0.36]]) bell(a, cx + dx, cy + dy, z + zb, R * 0.55, R * 0.08, R * 0.2, 12);
      for (let i = 0; i < 4; i++) {
        const g = i * PI / 2, P = (r, t, zz) => [cx + m.cos(g) * r - m.sin(g) * t, cy + m.sin(g) * r + m.cos(g) * t, zz], zf = zt - R * 0.2, fh = R * 0.5;
        const fr = [P(R, -R * 0.3, zf), P(R * 1.55, -R * 0.3, zf), P(R * 1.55, R * 0.3, zf), P(R, R * 0.3, zf), P(R, -R * 0.3, zf)];
        // grid fin drawn in the radial-vertical plane
        const Q = (r, zz, t = 0) => P(r, t, zz); a.tube([Q(R, zf - fh / 2), Q(R * 1.55, zf - fh / 2), Q(R * 1.55, zf + fh / 2), Q(R, zf + fh / 2), Q(R, zf - fh / 2)], Array(5).fill(R * 0.012), 4);
        for (let j = 1; j < 4; j++) { a.tube([Q(R + (R * 0.55 * j) / 4, zf - fh / 2), Q(R + (R * 0.55 * j) / 4, zf + fh / 2)], [R * 0.008, R * 0.008], 4); a.tube([Q(R, zf - fh / 2 + (fh * j) / 4), Q(R * 1.55, zf - fh / 2 + (fh * j) / 4)], [R * 0.008, R * 0.008], 4); }
        a.tube([Q(R * 0.98, zf), Q(R * 1.12, zf)], [R * 0.03, R * 0.03], 6);
        const g2 = g + PI / 4, L = (r, zz) => [cx + m.cos(g2) * r, cy + m.sin(g2) * r, zz], hz = z + zb + Hs * 0.3, fx = R * 1.52;
        a.tube([L(R, hz), L(fx, z + 150)], [R * 0.045, R * 0.04], 8); a.tube([L(R, z + zb + Hs * 0.08), L(R + (fx - R) * 0.55, z + 150 + (hz - z - 150) * 0.45)], [R * 0.02, R * 0.02], 6); a.cyl(...L(fx, 0).slice(0, 2), z + 150, z + 190, R * 0.15, 14);
      }
      a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R * 1.7, 'EQUIP-DETAIL'); for (let i = 0; i < 4; i++) { const g = i * PI / 2 + PI / 4; a.line(cx + m.cos(g) * R, cy + m.sin(g) * R, cx + m.cos(g) * R * 1.52, cy + m.sin(g) * R * 1.52, 'EQUIP-DETAIL'); a.circ(cx + m.cos(g) * R * 1.52, cy + m.sin(g) * R * 1.52, R * 0.15, 'EQUIP-DETAIL'); a.rect(cx + m.cos(i * PI / 2) * R * 1.28 - R * 0.28, cy + m.sin(i * PI / 2) * R * 1.28 - R * 0.28, cx + m.cos(i * PI / 2) * R * 1.28 + R * 0.28, cy + m.sin(i * PI / 2) * R * 1.28 + R * 0.28, 'EQUIP-HIDDEN'); }
      a.log('Added the pad plate, the stage body with bands and domed cap, four lattice grid fins, four hinged legs with struts and foot pads and the engine bells under the tail (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/launch', title: 'Generic crew access arm on a service tower stub',
    desc: (v) => `Crew access arm: a ${v.tw} ft braced lattice tower stub with a pivot post, a ${v.arm} ft side-braced truss walkway with a deck, and an enclosed access room at the end with a door frame and roof; two guarded landings on the tower.`,
    vs: [[100, 40], [130, 55], [160, 70], [190, 85]].map(([tw, arm]) => { const hw = tw * 12 * IN * 0.02, roomL = 3200, W = 2 * hw + arm * 12 * IN + roomL + 400, D = 2 * hw + 400, H = tw * 12 * IN; return [`${tw} ft tower, ${arm} ft arm`, W / IN, D / IN, H / IN, 0, { tw, arm, hw, roomL }]; }),
    build: (a, v) => {
      const { hw, roomL, arm } = v, z = a.Z0, H = a.H, tx = a.X0 + hw + 200, cy = a.cy, z1 = z + H - 250, za = z + H * 0.8, La = arm * 12 * IN, ax0 = tx + hw;
      a.box(tx - hw * 1.15, cy - hw * 1.15, z, tx + hw * 1.15, cy + hw * 1.15, z + 250); lattice(a, tx, cy, z + 250, z1, hw, hw * 0.88, Math.round(v.tw / 10), 26);
      a.box(tx - hw * 1.05, cy - hw * 1.05, z1, tx + hw * 1.05, cy + hw * 1.05, z1 + 140);
      for (const f of [0.55, 0.8]) { const zz = z + H * f; a.box(tx - hw - 400, cy - hw - 400, zz - 60, tx + hw + 400, cy + hw + 400, zz); guard(a, tx - hw - 400, cy - hw - 400, tx + hw + 400, cy + hw + 400, zz, 1050, 12); }
      a.cyl(tx + hw + 220, cy, za - 900, za + 900, 90, 12);
      for (const sy of [-1, 1]) { const yy = cy + sy * 520; a.tube([[ax0, yy, za + 600], [ax0 + La, yy, za + 600]], [34, 34], 6); a.tube([[ax0, yy, za - 500], [ax0 + La, yy, za - 500]], [34, 34], 6);
        const nb = Math.round(arm / 5); for (let i = 0; i < nb; i++) { const xa = ax0 + (La * i) / nb, xb = ax0 + (La * (i + 1)) / nb; a.tube([[xa, yy, za - 500], [xb, yy, za + 600]], [18, 18], 4); a.tube([[xb, yy, za - 500], [xb, yy, za + 600]], [18, 18], 4); } }
      a.box(ax0, cy - 560, za - 560, ax0 + La, cy + 560, za - 480); guard(a, ax0, cy - 560, ax0 + La, cy + 560, za - 480, 1050, 12);
      const rx = ax0 + La; a.box(rx, cy - 1300, za - 600, rx + roomL, cy + 1300, za + 1900); a.box(rx - 60, cy - 1360, za + 1900, rx + roomL + 60, cy + 1360, za + 2000); a.box(rx + roomL, cy - 650, za - 560, rx + roomL + 90, cy + 650, za + 1500); a.frame(rx + roomL, za - 560, rx + roomL + 120, za + 1560, cy - 780, cy + 780, 80);
      a.box(rx + 600, cy - 1360, za + 400, rx + 1400, cy - 1300, za + 1100); a.box(rx + 600, cy + 1300, za + 400, rx + 1400, cy + 1360, za + 1100);
      a.rect(tx - hw * 1.15, cy - hw * 1.15, tx + hw * 1.15, cy + hw * 1.15, 'EQUIP'); a.rect(tx - hw, cy - hw, tx + hw, cy + hw, 'EQUIP-DETAIL'); a.rect(ax0, cy - 560, ax0 + La, cy + 560, 'EQUIP'); a.rect(rx, cy - 1300, rx + roomL, cy + 1300, 'EQUIP'); a.circ(tx + hw + 220, cy, 90, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the braced tower stub with two guarded landings and a pivot post, the side-braced truss walkway with deck and rails, and the access room with door frame, windows and roof (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/launch', title: 'Generic capsule with a launch escape tower on a service ring',
    desc: (v) => `Crew capsule ${v.dia} ft across with a launch escape tower: a service ring and base plate, a heat-shield disc, a conical capsule with a hatch and window, four struts to a solid motor with four canted nozzles and an ogive nose.`,
    vs: [8, 10, 12, 14].map((dia) => { const R = dia * 152.4, H = 300 + 90 + R * 1.05 + R * 2.2 + R * 1.6 + R * 0.9 + 60, W = 2.7 * R; return [`${dia} ft capsule`, W / IN, W / IN, H / IN, 0, { dia, R }]; }),
    build: (a, v) => {
      const R = v.R, cx = a.cx, cy = a.cy, z = a.Z0, c0 = z + 390, c1 = c0 + R * 1.05, s1 = c1 + R * 2.2, m1 = s1 + R * 1.6;
      a.cyl(cx, cy, z, z + 120, R * 1.3, 36); for (let i = 0; i < 4; i++) { const g = i * PI / 2 + PI / 4; a.tube([[cx + m.cos(g) * R * 1.05, cy + m.sin(g) * R * 1.05, z + 120], [cx + m.cos(g) * R * 0.85, cy + m.sin(g) * R * 0.85, c0 - 20]], [R * 0.06, R * 0.06], 8); }
      ring3(a, [cx, cy, z + 300], [0, 0, 1], R * 0.97, R * 0.03, 32); a.cyl(cx, cy, c0 - 90, c0, R * 1.03, 36);
      a.tube([[cx, cy, c0], [cx, cy, c0 + R * 0.35], [cx, cy, c1]], [R, R * 0.62, R * 0.3], 30); ring3(a, [cx, cy, c1], [0, 0, 1], R * 0.3, R * 0.04, 20);
      a.box(cx - R * 0.12, cy - R * 0.9, c0 + R * 0.2, cx + R * 0.12, cy - R * 0.62, c0 + R * 0.5); a.ell(cx + R * 0.38, cy - R * 0.62, c0 + R * 0.35, R * 0.06, R * 0.02, R * 0.06, 8, 5);
      for (let i = 0; i < 4; i++) { const g = i * PI / 2 + PI / 4, r0 = R * 0.26; a.tube([[cx + m.cos(g) * r0, cy + m.sin(g) * r0, c1], [cx + m.cos(g) * r0 * 1.15, cy + m.sin(g) * r0 * 1.15, s1]], [R * 0.035, R * 0.035], 6); }
      a.cyl(cx, cy, s1, m1, R * 0.3, 24); band(a, cx, cy, s1 + R * 0.5, R * 0.315, 40, 24); a.cyl(cx, cy, s1 - 60, s1 + 80, R * 0.34, 24); ogive(a, cx, cy, m1, m1 + R * 0.9, R * 0.3, 18);
      for (let i = 0; i < 4; i++) { const g = i * PI / 2; a.tube([[cx + m.cos(g) * R * 0.28, cy + m.sin(g) * R * 0.28, s1 + R * 0.45], [cx + m.cos(g) * R * 0.52, cy + m.sin(g) * R * 0.52, s1 + R * 0.12]], [R * 0.05, R * 0.1], 10); }
      a.circ(cx, cy, R * 1.3, 'EQUIP'); a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.3, 'EQUIP-DETAIL'); for (let i = 0; i < 4; i++) { const g = i * PI / 2 + PI / 4; a.line(cx + m.cos(g) * R * 0.85, cy + m.sin(g) * R * 0.85, cx + m.cos(g) * R * 1.05, cy + m.sin(g) * R * 1.05, 'EQUIP-DETAIL'); } a.outline('EQUIP-HIDDEN');
      a.log('Added the base plate and service ring with four posts, the heat-shield disc, the conical capsule with hatch and window, four struts to the motor, its four canted nozzles and the ogive nose (plan and 3D).');
    } }),

  // ===================================================== spacecraft =====================================================
  fam({ cat: 'aerospace/spacecraft', title: 'Generic gridded ion thruster on a gimbal bracket',
    desc: (v) => `Electric thruster, ${v.dia} in across the grids, on a test base: a finned discharge chamber with magnet bands, three concentric-ring grids at the exit, a feed line and neutralizer cathode on a bracket, and a gimbal ring with two actuator rods to a back plate.`,
    vs: [4, 8, 12, 16, 20].map((dia) => { const R = (dia / 2) * IN, L = R * 2.2; return [`${dia} in grid`, R * 3.6 / IN, (L + R * 0.9 + 140) / IN, (R * 3.2 + 60) / IN, 0, { dia, R, L }]; }),
    build: (a, v) => {
      const { R, L } = v, cx = a.cx, z = a.Z0, yb = a.YB, zc = z + 60 + R * 1.5, yf = a.YF + 70;
      a.box(a.X0, a.YF, z, a.X1, yb, z + 30); a.box(cx - R * 1.7, yb - 40, z + 30, cx + R * 1.7, yb - 10, z + 60 + R * 3.1);
      a.ycyl(yf + R * 0.5, yb - 220, cx, zc, R * 1.12, 28); for (let i = 1; i <= 4; i++) a.ycyl(yf + R * 0.5 + (L * i) / 5 - 20, yf + R * 0.5 + (L * i) / 5 + 20, cx, zc, R * 1.18, 28);
      a.tube([[cx, yf + R * 0.5, zc], [cx, yf + R * 0.18, zc], [cx, yf, zc]], [R * 1.12, R * 1.02, R * 1.0], 28);
      for (let i = 0; i < 3; i++) { const y = yf + i * (R * 0.06 + 8); a.ycyl(y, y + R * 0.05, cx, zc, R, 30); for (let k = 1; k <= 4; k++) ring3(a, [cx, y + R * 0.025, zc], [0, 1, 0], (R * k) / 4.4, R * 0.008, 24); }
      a.ycyl(yb - 220, yb - 70, cx, zc, R * 0.4, 16); a.tube([[cx, yb - 70, zc], [cx, yb - 20, zc + R * 0.8], [cx + R * 1.2, yb - 20, zc + R * 0.8]], [R * 0.06, R * 0.06, R * 0.06], 8);
      a.tube([[cx + R * 1.32, yf + R * 0.9, zc + R * 0.3], [cx + R * 1.32, yf + R * 0.2, zc + R * 0.3]], [R * 0.09, R * 0.06], 10); a.box(cx + R * 1.1, yf + R * 0.95, zc + R * 0.2, cx + R * 1.34, yf + R * 1.15, zc + R * 0.4);
      ring3(a, [cx, yb - 140, zc], [0, 1, 0], R * 1.3, R * 0.07, 28); for (const s of [-1, 1]) { a.tube([[cx + s * R * 1.3, yb - 140, zc], [cx + s * R * 1.5, yb - 60, zc + R * 0.9]], [R * 0.04, R * 0.04], 6); a.box(cx + s * R * 1.5 - 40, yb - 70, zc + R * 0.85, cx + s * R * 1.5 + 40, yb - 12, zc + R * 0.95); }
      a.box(cx - R * 1.1, yb - 120, z + 30, cx + R * 1.1, yb - 60, zc - R * 1.2); a.circ(cx, yf + R * 0.5 + L / 2, R * 1.12, 'EQUIP-HIDDEN'); a.rect(cx - R * 1.12, yf, cx + R * 1.12, yb - 220, 'EQUIP'); for (let i = 1; i <= 4; i++) a.line(cx - R * 1.18, yf + R * 0.5 + (L * i) / 5, cx + R * 1.18, yf + R * 0.5 + (L * i) / 5, 'EQUIP-DETAIL'); a.rect(cx - R * 1.7, yb - 40, cx + R * 1.7, yb, 'EQUIP-DETAIL'); a.rect(cx + R * 1.1, yf + R * 0.2, cx + R * 1.34, yf + R * 1.15, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the finned discharge chamber with magnet bands, the three-grid exit with concentric rings, feed line, neutralizer, the gimbal ring with two actuator rods and the back plate on a base (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/spacecraft', title: 'Generic truss segment with radiator wings',
    desc: (v) => `Space station truss segment of ${v.n} square bays, ${v.n * 1.8} m long: four longerons, braced bay frames with diagonals on every face, end plates, an utility tray on top, two flat radiator wings on standoffs with cross ribs, and two floor cradles.`,
    vs: [2, 3, 4, 5, 6, 8].map((n) => { const hw = 700, bay = 1800, ew = 1700, W = n * bay + 500, D = 2 * (hw + 300 + ew) + 80, H = 400 + hw * 2 + 280; return [`${n} bays`, W / IN, D / IN, H / IN, 0, { n, hw, bay, ew }]; }),
    build: (a, v) => {
      const { n, hw, bay, ew } = v, cy = a.cy, z = a.Z0, zc = z + 400 + hw, x0 = a.X0 + 250, xn = (i) => x0 + i * bay;
      for (const sy of [-1, 1]) for (const sz of [-1, 1]) a.tube([[xn(0), cy + sy * hw, zc + sz * hw], [xn(n), cy + sy * hw, zc + sz * hw]], [34, 34], 6);
      for (let i = 0; i <= n; i++) { a.tube([[xn(i), cy - hw, zc - hw], [xn(i), cy + hw, zc - hw], [xn(i), cy + hw, zc + hw], [xn(i), cy - hw, zc + hw], [xn(i), cy - hw, zc - hw]], Array(5).fill(22), 5); }
      for (let i = 0; i < n; i++) { const d = i % 2 ? 1 : -1; a.tube([[xn(i), cy - hw, zc + hw * d], [xn(i + 1), cy + hw, zc + hw * d]], [16, 16], 4); a.tube([[xn(i), cy - hw, zc - hw * d], [xn(i + 1), cy + hw, zc - hw * d]], [16, 16], 4); a.tube([[xn(i), cy - hw * d, zc - hw], [xn(i + 1), cy - hw * d, zc + hw]], [16, 16], 4); a.tube([[xn(i), cy + hw * d, zc - hw], [xn(i + 1), cy + hw * d, zc + hw]], [16, 16], 4); }
      for (const [xa, s] of [[xn(0), -1], [xn(n), 1]]) a.box(xa + (s < 0 ? -110 : 0), cy - hw - 40, zc - hw - 40, xa + (s < 0 ? 0 : 110), cy + hw + 40, zc + hw + 40);
      a.box(xn(0) + 120, cy - 260, zc + hw + 50, xn(n) - 120, cy + 260, zc + hw + 210); for (let i = 0; i < n; i++) a.box(xn(i) + 400, cy - 250, zc + hw + 210, xn(i) + 440, cy + 250, zc + hw + 250);
      for (const s of [-1, 1]) { const ya = cy + s * (hw + 300), yb2 = cy + s * (hw + 300 + ew); a.box(xn(0) + 200, Math.min(ya, yb2), zc - 22, xn(n) - 200, Math.max(ya, yb2), zc + 22); for (let i = 0; i <= n; i++) { const xr = xn(i) + (i === 0 ? 225 : 0) - (i === n ? 225 : 0); a.box(xr - 25, Math.min(ya, yb2), zc + 22, xr + 25, Math.max(ya, yb2), zc + 60); a.tube([[xn(i), cy + s * hw, zc], [xn(i), ya, zc]], [16, 16], 4); } a.tube([[xn(0) + 200, yb2, zc + 40], [xn(n) - 200, yb2, zc + 40]], [18, 18], 6); }
      for (const xa of [xn(0) + 300, xn(n) - 300]) { a.box(xa - 220, cy - hw * 1.1, z, xa + 220, cy + hw * 1.1, zc - hw - 10); a.rect(xa - 220, cy - hw * 1.1, xa + 220, cy + hw * 1.1, 'EQUIP-DETAIL'); }
      a.rect(xn(0), cy - hw, xn(n), cy + hw, 'EQUIP'); for (const s of [-1, 1]) a.rect(xn(0) + 200, Math.min(cy + s * (hw + 300), cy + s * (hw + 300 + ew)), xn(n) - 200, Math.max(cy + s * (hw + 300), cy + s * (hw + 300 + ew)), 'EQUIP'); for (let i = 0; i <= n; i++) a.line(xn(i), cy - hw, xn(i), cy + hw, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the four longerons, braced bay frames with diagonals, end plates, the top utility tray, two radiator wings on standoffs with cross ribs and two floor cradles (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/spacecraft', title: 'Generic orbital robot arm with two booms',
    desc: (v) => `Space manipulator arm, ${v.reach} ft reach, on a base plate: a round pedestal and shoulder joint housing, an upper boom raised at 66 degrees, an elbow housing with a camera, a forearm boom angled down, a wrist and a ring-and-prong grapple end effector.`,
    vs: [12, 20, 30, 45, 60].map((reach) => { const Lr = reach * 304.8, r = Lr * 0.014, pb = Lr * 0.12, hb = Lr * 0.1, L1 = Lr * 0.5, L2 = Lr * 0.5, dx1 = L1 * m.cos(1.152), dz1 = L1 * m.sin(1.152), dx2 = L2 * m.cos(0.26), dz2 = L2 * m.sin(0.26);
      const W = pb * 2 + dx1 + dx2 + r * 6, H = hb + dz1 + r * 6 + 60; return [`${reach} ft reach`, W / IN, (2 * pb + 100) / IN, H / IN, 0, { reach, Lr, r, pb, hb, L1, L2, dx1, dz1, dx2, dz2 }]; }),
    build: (a, v) => {
      const { Lr, r, pb, hb, L1, L2, dx1, dz1, dx2, dz2 } = v, z = a.Z0, cy = a.cy, bx = a.X0 + pb + 50, sz = z + hb;
      a.cyl(bx, cy, z, z + hb * 0.3, pb, 32); a.cyl(bx, cy, z + hb * 0.3, sz, r * 2.4, 20); a.ell(bx, cy, sz, r * 2.2, r * 2.2, r * 2.2, 14, 8);
      const e = [bx + dx1, cy, sz + dz1], w = [e[0] + dx2, cy, e[2] - dz2];
      a.tube([[bx, cy, sz], [bx + dx1 * 0.5, cy, sz + dz1 * 0.5], e], [r * 1.6, r * 1.3, r * 1.3], 16); a.ell(e[0], e[1], e[2], r * 1.7, r * 1.7, r * 1.7, 14, 8); a.cyl(e[0], cy - r * 1.7, e[2] - r * 0.5, e[2] + r * 0.5, r * 0.8, 10);
      a.tube([e, [e[0] + dx2 * 0.5, cy, e[2] - dz2 * 0.5], w], [r * 1.3, r * 1.1, r * 1.0], 14); a.ell(w[0], w[1], w[2], r * 1.3, r * 1.3, r * 1.3, 12, 6);
      const u = unit([dx2, 0, -dz2]); const [e1, e2] = basis(u), ep = add3(w, u, r * 3); a.tube([w, ep], [r * 1.0, r * 1.0], 12); ring3(a, ep, u, r * 1.5, r * 0.25, 18);
      for (let k = 0; k < 3; k++) { const g = k * PI * 2 / 3; a.tube([ep, add3(add3(add3(ep, u, r * 1.2), e1, m.cos(g) * r * 1.3), e2, m.sin(g) * r * 1.3)], [r * 0.18, r * 0.12], 5); }
      a.box(bx - r * 5, cy - r * 3, z + hb * 0.3, bx + r * 5, cy + r * 3, z + hb * 0.3 + r); ring3(a, [bx, cy, z + hb * 0.15], [0, 0, 1], pb * 0.8, r * 0.3, 24);
      a.circ(bx, cy, pb, 'EQUIP'); a.circ(bx, cy, r * 2.4, 'EQUIP-DETAIL'); a.line(bx, cy, w[0], cy, 'EQUIP-DETAIL'); a.circ(e[0], cy, r * 1.7, 'EQUIP-DETAIL'); a.circ(ep[0], cy, r * 1.5, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the base plate, pedestal and shoulder housing, the raised upper boom, elbow housing with camera, angled forearm, wrist and the ring grapple with three prongs (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/spacecraft', title: 'Generic crewed airlock module on cradles',
    desc: (v) => `Airlock module ${v.dia} ft across and ${v.len} ft long on two cradles: a pressure shell with weld bands, an end hatch ring and door, a docking cone with a ring at the other end, a raised equipment-lock hatch, two window rings and outside handrails on standoffs.`,
    vs: [[6, 10], [8, 13], [10, 16], [12, 20]].map(([dia, len]) => { const R = dia * 152.4; return [`${dia} ft by ${len} ft`, len * 12 + dia * 12 * 0.5 + 24, (2 * R + 300) / IN, (400 + 2.8 * R + 120) / IN, 0, { dia, len }]; }),
    build: (a, v) => {
      const R = v.dia * 152.4, Lc = v.len * 12 * IN, cx = a.cx, cy = a.cy, z = a.Z0, zc = z + 400 + R, x0 = a.X0 + R * 0.25 + 20, x1 = x0 + Lc;
      a.xcyl(x0, x1, cy, zc, R, 30); for (const f of [0.2, 0.4, 0.6, 0.8]) a.xcyl(x0 + Lc * f - 20, x0 + Lc * f + 20, cy, zc, R * 1.015, 30);
      a.tube([[x0, cy, zc], [x0 - R * 0.12, cy, zc], [x0 - R * 0.25, cy, zc]], [R, R * 0.7, R * 0.55], 24); ring3(a, [x0 - R * 0.25, cy, zc], [1, 0, 0], R * 0.55, R * 0.05, 24); a.xcyl(x0 - R * 0.27, x0 - R * 0.2, cy, zc, R * 0.46, 24);
      for (let k = 0; k < 8; k++) { const g = (k / 8) * 2 * PI; a.box(x0 - R * 0.3, cy + m.cos(g) * R * 0.5 - 18, zc + m.sin(g) * R * 0.5 - 18, x0 - R * 0.25, cy + m.cos(g) * R * 0.5 + 18, zc + m.sin(g) * R * 0.5 + 18); }
      a.tube([[x1, cy, zc], [x1 + R * 0.2, cy, zc], [x1 + R * 0.45, cy, zc]], [R, R * 0.8, R * 0.6], 24); ring3(a, [x1 + R * 0.45, cy, zc], [1, 0, 0], R * 0.6, R * 0.05, 24); for (let k = 0; k < 3; k++) { const g = k * 2 * PI / 3; a.tube([[x1 + R * 0.45, cy + m.cos(g) * R * 0.6, zc + m.sin(g) * R * 0.6], [x1 + R * 0.5, cy + m.cos(g) * R * 0.5, zc + m.sin(g) * R * 0.5]], [R * 0.04, R * 0.04], 5); }
      const lx = x0 + Lc * 0.5; a.cyl(lx, cy, zc + R * 0.8, zc + R * 1.8, R * 0.42, 24); ring3(a, [lx, cy, zc + R * 1.8], [0, 0, 1], R * 0.42, R * 0.045, 24); a.cyl(lx, cy, zc + R * 1.8, zc + R * 1.86, R * 0.34, 20); for (let k = 0; k < 6; k++) { const g = k * PI / 3; a.cyl(lx + m.cos(g) * R * 0.38, cy + m.sin(g) * R * 0.38, zc + R * 1.86, zc + R * 1.92, 18, 6); }
      for (const f of [0.3, 0.72]) { ring3(a, [x0 + Lc * f, cy - R * 0.97, zc + R * 0.15], [0, 1, 0], R * 0.14, R * 0.025, 16); a.ycyl(cy - R * 1.0, cy - R * 0.94, x0 + Lc * f, zc + R * 0.15, R * 0.12, 14); }
      for (const [zo, yo] of [[R * 0.7, -R * 0.72], [-R * 0.1, -R * 1.02]]) { a.tube([[x0 + Lc * 0.1, cy + yo, zc + zo], [x0 + Lc * 0.9, cy + yo, zc + zo]], [R * 0.025, R * 0.025], 6); for (const f of [0.1, 0.5, 0.9]) a.tube([[x0 + Lc * f, cy + yo * 0.97, zc + zo - R * 0.02], [x0 + Lc * f, cy + yo * 0.97 * 1.04, zc + zo]], [R * 0.02, R * 0.02], 4); }
      for (const f of [0.2, 0.8]) { const sx = x0 + Lc * f; a.box(sx - R * 0.18, cy - R * 1.05, z, sx + R * 0.18, cy + R * 1.05, z + 90); saddleX(a, sx, R * 0.32, R, zc, cy, z + 90, 12); a.rect(sx - R * 0.16, cy - R * 1.05, sx + R * 0.16, cy + R * 1.05, 'EQUIP-DETAIL'); }
      a.rect(x0 - R * 0.25, cy - R, x1 + R * 0.45, cy + R, 'EQUIP'); a.circ(lx, cy, R * 0.42, 'EQUIP-DETAIL'); a.rect(x0 - R * 0.3, cy - R * 0.55, x0, cy + R * 0.55, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the shell with weld bands, the hatch ring with latches, the docking cone with ring, the raised equipment-lock hatch, two window rings, handrails on standoffs and two cradles (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/spacecraft', title: 'Generic atmospheric entry probe on a tripod stand',
    desc: (v) => `Entry probe ${v.dia} ft across on a display tripod: a blunt sphere-cone heat shield with four tile rings, a rim band, a tapered backshell with four instrument ports, a parachute cover at the tail and a clamp ring carried on three legs with foot pads.`,
    vs: [2, 3, 4, 5, 6].map((dia) => { const R = dia * 152.4, hf = R * 0.364, H = R * 0.9 + R * 1.1 + hf + R * 0.12 + 40, W = 2.4 * R; return [`${dia} ft probe`, W / IN, W / IN, H / IN, 0, { dia, R, hf }]; }),
    build: (a, v) => {
      const { R, hf } = v, cx = a.cx, cy = a.cy, z = a.Z0, zb = z + R * 0.9, zr = zb + R * 1.1;
      a.tube([[cx, cy, zb - R * 0.2], [cx, cy, zb], [cx, cy, zb + R * 0.5], [cx, cy, zr]], [R * 0.3, R * 0.33, R * 0.62, R], 30); a.cyl(cx, cy, zb - R * 0.2, zb + 10, R * 0.31, 24);
      band(a, cx, cy, zr, R * 1.025, R * 0.07, 36);
      a.tube([[cx, cy, zr], [cx, cy, zr + hf * 0.35], [cx, cy, zr + hf * 0.8], [cx, cy, zr + hf * 0.95]], [R, R * 0.7, R * 0.25, R * 0.12], 32); a.ell(cx, cy, zr + hf * 0.95, R * 0.12, R * 0.12, R * 0.06, 12, 5);
      for (const f of [0.2, 0.45, 0.65, 0.82]) { const rr = R * (1 - f * 0.93); ring3(a, [cx, cy, zr + hf * f * 0.95 + R * 0.01], [0, 0, 1], rr * 1.003, R * 0.01, 28); }
      for (let k = 0; k < 4; k++) { const g = k * PI / 2 + PI / 4, rr = R * 0.52; a.cyl(cx + m.cos(g) * rr, cy + m.sin(g) * rr, zb + R * 0.55, zb + R * 0.72, R * 0.06, 8); }
      const zk = zb + R * 0.3; ring3(a, [cx, cy, zk], [0, 0, 1], R * 0.54, R * 0.035, 24);
      for (let k = 0; k < 3; k++) { const g = k * 2 * PI / 3 + PI / 6, fx = cx + m.cos(g) * R * 1.05, fy = cy + m.sin(g) * R * 1.05; a.tube([[cx + m.cos(g) * R * 0.54, cy + m.sin(g) * R * 0.54, zk], [fx, fy, z + 60]], [R * 0.03, R * 0.04], 8); a.cyl(fx, fy, z, z + 60, R * 0.12, 12); }
      a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R * 0.62, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.3, 'EQUIP-DETAIL'); for (let k = 0; k < 3; k++) { const g = k * 2 * PI / 3 + PI / 6; a.line(cx, cy, cx + m.cos(g) * R * 1.05, cy + m.sin(g) * R * 1.05, 'EQUIP-DETAIL'); a.circ(cx + m.cos(g) * R * 1.05, cy + m.sin(g) * R * 1.05, R * 0.12, 'EQUIP-DETAIL'); } a.outline('EQUIP-HIDDEN');
      a.log('Added the blunt sphere-cone heat shield with tile rings, the rim band, the tapered backshell with ports and cover, the clamp ring and three legs with foot pads (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/spacecraft', title: 'Generic heat-pipe radiator panel on floor feet',
    desc: (v) => `Spacecraft radiator panel ${v.w} in wide and ${v.h} in tall standing on two floor feet: a face sheet in a perimeter frame, ${v.pipes} vertical heat pipes on the face, top and bottom header pipes with end fittings, and four mounting brackets with standoffs.`,
    vs: [24, 36, 48, 72, 96].map((w) => { const h = Math.round(w * 0.8), pipes = Math.max(4, Math.round(w / 4.7)); return [`${w} in by ${h} in`, w + 6, 16, h + 6, 0, { w, h, pipes }]; }),
    build: (a, v) => {
      const cx = a.cx, cy = a.cy, z = a.Z0, pw = v.w * IN, ph = v.h * IN, zb = z + 160, x0 = cx - pw / 2, x1 = cx + pw / 2;
      a.box(x0, cy - 14, zb, x1, cy + 14, zb + ph); const fb = 28; a.box(x0 - 6, cy - 24, zb, x0 + fb, cy + 24, zb + ph); a.box(x1 - fb, cy - 24, zb, x1 + 6, cy + 24, zb + ph); a.box(x0, cy - 24, zb, x1, cy + 24, zb + fb); a.box(x0, cy - 24, zb + ph - fb, x1, cy + 24, zb + ph);
      for (let i = 0; i < v.pipes; i++) { const x = x0 + fb + ((pw - 2 * fb) * (i + 0.5)) / v.pipes; a.tube([[x, cy - 22, zb + fb + 20], [x, cy - 22, zb + ph - fb - 20]], [9, 9], 6); }
      a.tube([[x0 + fb + 10, cy - 30, zb + ph - fb - 14], [x1 - fb - 10, cy - 30, zb + ph - fb - 14]], [13, 13], 8); a.tube([[x0 + fb + 10, cy - 30, zb + fb + 14], [x1 - fb - 10, cy - 30, zb + fb + 14]], [13, 13], 8);
      for (const [xe, s] of [[x0 + fb + 10, -1], [x1 - fb - 10, 1]]) for (const zz of [zb + ph - fb - 14, zb + fb + 14]) a.xcyl(xe, xe + s * 22, cy - 30, zz, 18, 8);
      for (const sx of [0.18, 0.82]) for (const sz of [0.15, 0.85]) { const bx = x0 + pw * sx, bz = zb + ph * sz; a.box(bx - 30, cy + 24, bz - 30, bx + 30, cy + 70, bz + 30); a.cyl(bx, cy + 70, bz - 6, bz + 6, 6, 6); }
      for (const sx of [0.2, 0.8]) { const bx = x0 + pw * sx; a.box(bx - 40, cy - 170, z, bx + 40, cy + 170, z + 60); a.box(bx - 20, cy - 24, z + 60, bx + 20, cy + 24, zb + 12); a.tube([[bx, cy - 150, z + 60], [bx, cy - 24, zb + 30]], [12, 12], 5); }
      a.rect(x0 - 6, cy - 24, x1 + 6, cy + 24, 'EQUIP'); for (const sx of [0.2, 0.8]) a.rect(x0 + pw * sx - 40, cy - 170, x0 + pw * sx + 40, cy + 170, 'EQUIP-DETAIL'); a.line(x0 + 20, cy - 30, x1 - 20, cy - 30, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the face sheet in its frame, vertical heat pipes, top and bottom headers with end fittings, four standoff brackets and two floor feet (plan and 3D).');
    } }),

  // ===================================================== structures =====================================================
  fam({ cat: 'aerospace/structures', title: 'Generic aircraft propeller on a display hub stand',
    desc: (v) => `Propeller of ${v.n} twisted blades, ${v.dia} in across: a hub barrel with blade cuffs, a pointed spinner, a short shaft to a column, and a base plate; blades taper in chord from root to tip and are pitched across their length.`,
    vs: [[2, 60], [3, 72], [4, 96], [5, 120], [6, 132]].map(([n, dia]) => { const R = (dia / 2) * IN, W = 2 * R + 150, D = R * 0.65 + 300, H = 2 * R + 300; return [`${n} blades, ${dia} in`, W / IN, D / IN, H / IN, 0, { n, R }]; }),
    build: (a, v) => {
      const R = v.R, cx = a.cx, z = a.Z0, zc = z + R + 150, yf = a.YF, yb = a.YB, yh = yf + 30 + R * 0.4;
      a.box(cx - R * 0.5, yb - 460, z, cx + R * 0.5, yb - 40, z + 60); a.box(cx - R * 0.09, yb - 360, z + 60, cx + R * 0.09, yb - 140, zc); a.ycyl(yh + R * 0.2, yb - 140, cx, zc, R * 0.07, 12);
      a.tube([[cx, yf + 30, zc], [cx, yf + 30 + R * 0.18, zc], [cx, yf + 30 + R * 0.35, zc]], [R * 0.01, R * 0.12, R * 0.15], 20); a.ycyl(yf + 30 + R * 0.35, yf + 30 + R * 0.6, cx, zc, R * 0.15, 20);
      for (let i = 0; i < v.n; i++) {
        const g = (i / v.n) * 2 * PI + PI / 2, er = [m.cos(g), m.sin(g)], et = [-m.sin(g), m.cos(g)], P = (r, c, yy) => [cx + er[0] * r + et[0] * c, yy, zc + er[1] * r + et[1] * c], r0 = R * 0.17, by = yf + 30 + R * 0.47;
        a.tube([P(R * 0.1, 0, by), P(r0 + R * 0.05, 0, by)], [R * 0.045, R * 0.045], 8);
        const N = 5; for (let k = 0; k < N; k++) { const f0 = k / N, f1 = (k + 1) / N, ra = r0 + (R - r0) * f0, rb = r0 + (R - r0) * f1, ca = R * (0.14 - 0.075 * f0), cb = R * (0.14 - 0.075 * f1), pa = R * 0.05 * (1 - f0 * 0.6), pb = R * 0.05 * (1 - f1 * 0.6);
          plateN(a, [P(ra, -ca / 2, by - pa), P(rb, -cb / 2, by - pb), P(rb, cb / 2, by + pb), P(ra, ca / 2, by + pa)], R * 0.014 + 4); }
      }
      a.line(cx - R, yh, cx + R, yh, 'EQUIP'); a.circ(cx, yf + 30 + R * 0.1, R * 0.12, 'EQUIP-DETAIL'); a.rect(cx - R * 0.5, yb - 460, cx + R * 0.5, yb - 40, 'EQUIP-DETAIL'); a.rect(cx - R * 0.09, yb - 360, cx + R * 0.09, yb - 140, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the pointed spinner, the hub barrel with blade cuffs, tapered and pitched blades, the shaft, column and base plate (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/structures', title: 'Generic control surface section on a two-cradle stand',
    desc: (v) => `Aileron-type control surface, ${v.span} ft span and ${v.ch} in chord: a blunt-nosed tapered-section shell, four hinge ears with pins at the leading edge, an actuator horn and rod, a trim tab at the outer end, and two cradle stands with padded saddles.`,
    vs: [6, 10, 14, 18, 24].map((span) => { const ch = Math.max(16, Math.round(span * 1.5 + 8)), c = ch * IN; return [`${span} ft span`, span * 12 + 16, c / IN + 22, (780 + c * 0.1 + 200) / IN, 0, { span, ch }]; }),
    build: (a, v) => {
      const S = v.span * 304.8, c = v.ch * IN, cx = a.cx, cy = a.cy, z = a.Z0, zc = z + 700 + c * 0.05, x0 = cx - S / 2, x1 = cx + S / 2, hf = (u) => c * 0.05 * m.pow(1 - u, 0.85) + 4;
      const us = [0, 0.04, 0.12, 0.3, 0.55, 0.8, 1], up = us.map((u) => [cy - c / 2 + u * c, zc + hf(u)]), lo = us.slice().reverse().map((u) => [cy - c / 2 + u * c, zc - hf(u)]);
      prismX(a, [...up, ...lo.slice(1, -1)].map(([y, zz]) => [y, zz]), x0, x1);
      for (const f of [0.1, 0.38, 0.62, 0.9]) { const hx = x0 + S * f; a.box(hx - 40, cy - c / 2 - 110, zc - 45, hx + 40, cy - c / 2 + 20, zc + 45); a.xcyl(hx - 70, hx + 70, cy - c / 2 - 90, zc, 22, 10); }
      const ax = x0 + S * 0.3; a.box(ax - 25, cy - c * 0.1, zc - hf(0.4) - 130, ax + 25, cy - c * 0.1 + 30, zc - hf(0.4)); a.tube([[ax, cy - c * 0.1 + 15, zc - hf(0.4) - 110], [ax, cy - c * 0.5 - 30, zc - hf(0.4) - 190]], [13, 13], 6);
      a.box(x1 - S * 0.14, cy + c * 0.34, zc - 10, x1 - S * 0.02, cy + c / 2 + 36, zc + 12); a.box(x0 - 12, cy - c / 2, zc - hf(0.1), x0, cy + c / 2, zc + hf(0.1)); a.box(x1, cy - c / 2, zc - hf(0.1), x1 + 12, cy + c / 2, zc + hf(0.1));
      for (const f of [0.2, 0.8]) { const sx = x0 + S * f; a.box(sx - 120, cy - c * 0.5 - 120, z, sx + 120, cy + c * 0.5 + 40, z + 60); for (const sy of [-1, 1]) a.box(sx - 40, cy + sy * c * 0.32 - 22, z + 60, sx + 40, cy + sy * c * 0.32 + 22, zc - hf(0.3) - 20); a.box(sx - 100, cy - c * 0.38, zc - hf(0.3) - 30, sx + 100, cy + c * 0.38, zc - hf(0.3) - 8); a.rect(sx - 120, cy - c * 0.5 - 120, sx + 120, cy + c * 0.5 + 40, 'EQUIP-DETAIL'); }
      a.rect(x0, cy - c / 2, x1, cy + c / 2, 'EQUIP'); for (const f of [0.1, 0.38, 0.62, 0.9]) a.circ(x0 + S * f, cy - c / 2 - 90, 22, 'EQUIP-DETAIL'); a.line(x0, cy - c / 2 + c * 0.04, x1, cy - c / 2 + c * 0.04, 'EQUIP-DETAIL'); a.rect(x1 - S * 0.14, cy + c * 0.34, x1 - S * 0.02, cy + c / 2 + 36, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the tapered-section shell with end ribs, four hinge ears with pins, the actuator horn and rod, the trim tab and two padded cradle stands (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/structures', title: 'Generic stringer-stiffened skin panel on an upright rack',
    desc: (v) => `Curved fuselage skin panel ${v.L} ft by ${v.w} ft standing on an upright rack, inside face to the front: a thin skin, ${v.ns} hat stringers along its length, curved frames across them with clips at every crossing, and two clamp posts on a footed base.`,
    vs: [[3, 2], [4, 3], [5, 4], [6, 5], [8, 6]].map(([L, w]) => { const R = 2286, th = (w * 304.8) / (2 * R), sag = R * (1 - m.cos(th)), ns = w * 2 + 1; return [`${L} ft by ${w} ft`, (L * 304.8 + 240) / IN, (sag + 120 + 55 + 300) / IN, (w * 304.8 + 500) / IN, 0, { L, w, ns, R, th, sag }]; }),
    build: (a, v) => {
      const { R, th, ns } = v, Lm = v.L * 304.8, cx = a.cx, z = a.Z0, zc = z + 250 + (v.w * 304.8) / 2, Cy = a.YB - 120 - R, x0 = cx - Lm / 2, x1 = cx + Lm / 2;
      const Pt = (r, phi, x) => [x, Cy + r * m.cos(phi), zc + r * m.sin(phi)];
      const N = 14; for (let k = 0; k < N; k++) { const p0 = -th + (2 * th * k) / N, p1 = -th + (2 * th * (k + 1)) / N; for (const r of [R, R + 5]) { const A = Pt(r, p0, x0), B = Pt(r, p0, x1), C = Pt(r, p1, x1), D = Pt(r, p1, x0); a.t.push([A, B, C], [A, C, D]); } for (const [pp, s] of [[p0, 0], [p1, 1]]) { /* edge walls */ } }
      for (const [xx] of [[x0], [x1]]) for (let k = 0; k < N; k++) { const p0 = -th + (2 * th * k) / N, p1 = -th + (2 * th * (k + 1)) / N; a.t.push([Pt(R, p0, xx), Pt(R + 5, p0, xx), Pt(R + 5, p1, xx)], [Pt(R, p0, xx), Pt(R + 5, p1, xx), Pt(R, p1, xx)]); }
      for (let i = 0; i < ns; i++) { const p = -th * 0.94 + (2 * th * 0.94 * i) / (ns - 1); a.tube([Pt(R - 22, p, x0 + 20), Pt(R - 22, p, x1 - 20)], [20, 20], 6); a.tube([Pt(R - 6, p, x0 + 20), Pt(R - 6, p, x1 - 20)], [9, 9], 4); }
      const nf = Math.max(2, Math.round(v.L / 1.6)); for (let j = 0; j <= nf; j++) { const xx = x0 + 120 + ((Lm - 240) * j) / nf, pts = []; for (let k = 0; k <= 16; k++) pts.push(Pt(R - 50, -th + (2 * th * k) / 16, xx)); a.tube(pts, pts.map(() => 14), 5);
        for (let i = 0; i < ns; i += 1) { const p = -th * 0.94 + (2 * th * 0.94 * i) / (ns - 1), q = Pt(R - 36, p, xx); a.box(q[0] - 18, q[1] - 14, q[2] - 18, q[0] + 18, q[1] + 14, q[2] + 18); } }
      for (const f of [0.15, 0.85]) { const xx = x0 + Lm * f; a.box(xx - 160, a.YF, z, xx + 160, a.YB - 120 - v.sag * 0.2, z + 50); a.box(xx - 24, a.YB - 120 - v.sag - 120, z + 50, xx + 24, a.YB - 120 - v.sag - 70, zc + 80); a.box(xx - 90, a.YB - 120 - v.sag - 140, zc - (v.w * 304.8) / 2 - 30, xx + 90, a.YB - 120 - v.sag - 40, zc - (v.w * 304.8) / 2 + 30); a.box(xx - 90, a.YB - 120 - v.sag - 140, zc + (v.w * 304.8) / 2 - 30, xx + 90, a.YB - 120 - v.sag - 40, zc + (v.w * 304.8) / 2 + 30); a.rect(xx - 160, a.YF, xx + 160, a.YB - 120, 'EQUIP-DETAIL'); }
      a.rect(x0, a.YB - 120 - v.sag, x1, a.YB - 120, 'EQUIP'); for (let j = 0; j <= nf; j++) { const xx = x0 + 120 + ((Lm - 240) * j) / nf; a.line(xx, a.YB - 120 - v.sag * 0.4, xx, a.YB - 150, 'EQUIP-DETAIL'); } a.outline('EQUIP-HIDDEN');
      a.log('Added the curved skin, hat stringers, curved frames with clips at each crossing and the two clamp posts on a footed base (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/structures', title: 'Generic fuselage window belt panel on a rack',
    desc: (v) => `Cabin skin panel, curved, with ${v.n} oval windows at 20 in pitch, drawn as raised frames with a darker pane set on the skin, belt stringers above and below, two curved frames and two clamp posts on a footed base.`,
    vs: [3, 4, 5, 6, 8].map((n) => { const R = 2286, w = 5, th = (w * 304.8) / (2 * R), sag = R * (1 - m.cos(th)); return [`${n} windows`, (n * 508 + 500 + 240) / IN, (sag + 120 + 55 + 300) / IN, (w * 304.8 + 500) / IN, 0, { n, R, th, sag, w }]; }),
    build: (a, v) => {
      const { R, th, n } = v, Lm = n * 508 + 500, cx = a.cx, z = a.Z0, zc = z + 250 + (v.w * 304.8) / 2, Cy = a.YB - 120 - R, x0 = cx - Lm / 2, x1 = cx + Lm / 2;
      const Pt = (r, phi, x) => [x, Cy + r * m.cos(phi), zc + r * m.sin(phi)];
      const N = 14; for (let k = 0; k < N; k++) { const p0 = -th + (2 * th * k) / N, p1 = -th + (2 * th * (k + 1)) / N; for (const r of [R, R + 5]) { const A = Pt(r, p0, x0), B = Pt(r, p0, x1), C = Pt(r, p1, x1), D = Pt(r, p1, x0); a.t.push([A, B, C], [A, C, D]); }
        for (const xx of [x0, x1]) a.t.push([Pt(R, p0, xx), Pt(R + 5, p0, xx), Pt(R + 5, p1, xx)], [Pt(R, p0, xx), Pt(R + 5, p1, xx), Pt(R, p1, xx)]); }
      for (const p of [-th * 0.6, -th * 0.4, th * 0.4, th * 0.6, th * 0.85, -th * 0.85]) a.tube([Pt(R - 22, p, x0 + 20), Pt(R - 22, p, x1 - 20)], [18, 18], 6);
      for (const f of [0.08, 0.92]) { const xx = x0 + Lm * f, pts = []; for (let k = 0; k <= 16; k++) pts.push(Pt(R - 50, -th + (2 * th * k) / 16, xx)); a.tube(pts, pts.map(() => 14), 5); }
      for (let i = 0; i < n; i++) { const xc = x0 + 250 + 508 * i + 254 - 254 + 0, rx = 125, rz = 175, ring = [], fan = []; for (let k = 0; k <= 24; k++) { const t = (k / 24) * 2 * PI, phi = (rz * m.sin(t)) / R, x = xc + rx * m.cos(t); ring.push(Pt(R + 9, phi, x)); fan.push(Pt(R + 7, phi * 0.86, xc + rx * 0.86 * m.cos(t))); }
        a.tube(ring, ring.map(() => 14), 6); const c0 = Pt(R + 7, 0, xc); for (let k = 0; k < 24; k++) a.t.push([c0, fan[k], fan[k + 1]], [c0, fan[k + 1], fan[k]]); }
      for (const f of [0.12, 0.88]) { const xx = x0 + Lm * f; a.box(xx - 160, a.YF, z, xx + 160, a.YB - 120 - v.sag * 0.2, z + 50); a.box(xx - 24, a.YB - 120 - v.sag - 120, z + 50, xx + 24, a.YB - 120 - v.sag - 70, zc + 80); a.box(xx - 90, a.YB - 120 - v.sag - 140, zc - (v.w * 304.8) / 2 - 30, xx + 90, a.YB - 120 - v.sag - 40, zc - (v.w * 304.8) / 2 + 30); a.box(xx - 90, a.YB - 120 - v.sag - 140, zc + (v.w * 304.8) / 2 - 30, xx + 90, a.YB - 120 - v.sag - 40, zc + (v.w * 304.8) / 2 + 30); a.rect(xx - 160, a.YF, xx + 160, a.YB - 120, 'EQUIP-DETAIL'); }
      a.rect(x0, a.YB - 120 - v.sag, x1, a.YB - 120, 'EQUIP'); for (let i = 0; i < n; i++) a.ellp(x0 + 250 + 508 * i, a.YB - 120 - v.sag, 125, 20, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the curved skin, belt stringers, two curved frames, oval window frames with dark panes and the two clamp posts on a footed base (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/structures', title: 'Generic nose landing gear leg with twin wheels on a test frame',
    desc: (v) => `Nose gear leg for a ${v.wd} in wheel: an outer cylinder, polished piston, upper and lower torque links with a pivot, a steering collar, an axle with twin wheels (tyre, rim and hub), a drag brace to the rear, a top trunnion pin and a test frame with two rear posts and a cross beam.`,
    vs: [16, 20, 26, 32, 38].map((wd) => { const Rw = (wd / 2) * IN, st = Rw * 6.5, H = st + Rw * 0.8 + 100, ww = Rw * 0.5, W = 2 * ww * 2 + Rw * 1.2 + 200, D = H * 0.3 + 400; return [`${wd} in wheels`, W / IN, D / IN, H / IN, 0, { wd, Rw, st, ww }]; }),
    build: (a, v) => {
      const { Rw, st, ww } = v, cx = a.cx, z = a.Z0, yb = a.YB, ys = a.YF + 250, ax = z + Rw, zt = a.Z1 - 100, rs = Rw * 0.2;
      for (const s of [-1, 1]) { const xc = cx + s * (ww * 1.1 + Rw * 0.1); a.xcyl(xc - ww / 2, xc + ww / 2, ys, ax, Rw, 24); a.xcyl(xc - ww / 2 - 12, xc + ww / 2 + 12, ys, ax, Rw * 0.62, 18); a.xcyl(xc - ww / 2 - 30, xc + ww / 2 + 30, ys, ax, Rw * 0.2, 12); a.rect(xc - ww / 2, ys - Rw, xc + ww / 2, ys + Rw, 'EQUIP-DETAIL'); }
      a.xcyl(cx - ww * 1.1 - Rw * 0.4, cx + ww * 1.1 + Rw * 0.4, ys, ax, rs * 0.55, 10);
      a.cyl(cx, ys, ax + Rw * 0.2, ax + (zt - ax) * 0.5, rs * 0.75, 14); a.cyl(cx, ys, ax + (zt - ax) * 0.4, zt - 120, rs, 16); ring3(a, [cx, ys, ax + (zt - ax) * 0.4], [0, 0, 1], rs * 1.15, rs * 0.12, 16); ring3(a, [cx, ys, zt - (zt - ax) * 0.22], [0, 0, 1], rs * 1.15, rs * 0.15, 16);
      a.xcyl(cx - rs * 1.8, cx + rs * 1.8, ys, zt, rs * 0.9, 12);
      const zl = ax + (zt - ax) * 0.4, zp = ax + (zt - ax) * 0.2; a.tube([[cx, ys, zl - 20], [cx + rs * 2.2, ys + rs * 0.5, zp + (zl - zp) * 0.5], [cx + rs * 0.2, ys, zp]], [rs * 0.14, rs * 0.14, rs * 0.14], 5); a.tube([[cx, ys, zl - 20], [cx - rs * 2.2, ys + rs * 0.5, zp + (zl - zp) * 0.5], [cx - rs * 0.2, ys, zp]], [rs * 0.14, rs * 0.14, rs * 0.14], 5);
      a.box(cx - rs * 0.9, ys - rs * 1.7, ax + Rw * 0.4, cx + rs * 0.9, ys - rs * 0.8, ax + Rw * 0.4 + rs * 1.4);
      a.tube([[cx, ys, zt - (zt - ax) * 0.3], [cx, yb - 260, zt - (zt - ax) * 0.05]], [rs * 0.35, rs * 0.35], 8); a.tube([[cx, ys, ax + (zt - ax) * 0.45], [cx, yb - 460, ax + (zt - ax) * 0.1]], [rs * 0.3, rs * 0.3], 8); a.box(cx - rs * 0.6, yb - 500, z, cx + rs * 0.6, yb - 200, z + 40);
      for (const s of [-1, 1]) { const px = cx + s * (ww * 2.2 + Rw * 0.5); a.cyl(px, yb - 160, z, zt + 60, 45, 10); a.box(px - 150, yb - 360, z, px + 150, yb - 40, z + 40); a.tube([[px, yb - 160, zt + 40], [cx + s * rs * 1.7, ys, zt]], [30, 30], 6); }
      a.tube([[cx - ww * 2.2 - Rw * 0.5, yb - 160, zt + 40], [cx + ww * 2.2 + Rw * 0.5, yb - 160, zt + 40]], [38, 38], 8);
      a.rect(a.X0, a.YF, a.X1, a.YB, 'EQUIP-HIDDEN'); a.circ(cx, ys, rs, 'EQUIP'); a.line(cx, ys, cx, yb - 260, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.rect(cx + s * (ww * 1.1 + Rw * 0.1) - ww / 2, ys - Rw, cx + s * (ww * 1.1 + Rw * 0.1) + ww / 2, ys + Rw, 'EQUIP');
      a.log('Added the outer cylinder and piston, steering collar, torque links, axle with twin wheels, drag brace, trunnion pin and the test frame with posts and cross beam (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/structures', title: 'Generic rocket interstage truss ring on three stands',
    desc: (v) => `Interstage structure ${v.dia} ft across and ${v.h} in tall: bottom and top flange rings joined by ${v.nb} zigzag diagonal pairs and vertical posts, small clips at the rings, and three padded stand posts under the lower ring.`,
    vs: [6, 9, 12, 16, 20].map((dia) => { const R = dia * 152.4, h = Math.round(dia * 12 * 0.5), W = 2 * R + 600; return [`${dia} ft ring`, W / IN, W / IN, (300 + h * IN + 100) / IN, 0, { dia, R, h, nb: Math.round(dia * 2.2) }]; }),
    build: (a, v) => {
      const { R, h, nb } = v, cx = a.cx, cy = a.cy, z = a.Z0, z0 = z + 300, z1 = z0 + h * IN, tr = R * 0.018;
      const pt = (i, zz, r = R) => [cx + m.cos((i / nb) * 2 * PI) * r, cy + m.sin((i / nb) * 2 * PI) * r, zz];
      for (const zz of [z0, z1]) { const pts = []; for (let i = 0; i <= nb * 2; i++) pts.push(pt(i / 2, zz)); a.tube(pts, pts.map(() => tr * 1.6), 6); ring3(a, [cx, cy, zz], [0, 0, 1], R - tr * 3, tr * 0.7, 36); }
      for (let i = 0; i < nb; i++) { const mid = pt(i + 0.5, (z0 + z1) / 2); a.tube([pt(i, z0), pt(i + 0.5, z1)], [tr, tr], 5); a.tube([pt(i + 0.5, z1), pt(i + 1, z0)], [tr, tr], 5); if (i % 3 === 0) a.tube([pt(i, z0), pt(i, z1)], [tr * 1.3, tr * 1.3], 6); const c = pt(i, z0); a.box(c[0] - 35, c[1] - 35, z0 - 6, c[0] + 35, c[1] + 35, z0 + 60); const d = pt(i, z1); a.box(d[0] - 35, d[1] - 35, z1 - 60, d[0] + 35, d[1] + 35, z1 + 6); }
      for (let k = 0; k < 3; k++) { const g = (k / 3) * 2 * PI + PI / 2, px = cx + m.cos(g) * (R - 40), py = cy + m.sin(g) * (R - 40); a.box(px - 200, py - 200, z, px + 200, py + 200, z + 50); a.cyl(px, py, z + 50, z0 - 20, 55, 10); a.cyl(px, py, z0 - 20, z0, 120, 12); a.rect(px - 200, py - 200, px + 200, py + 200, 'EQUIP-DETAIL'); }
      a.circ(cx, cy, R + tr * 1.6, 'EQUIP'); a.circ(cx, cy, R - tr * 3, 'EQUIP-DETAIL'); for (let i = 0; i < nb; i++) { const p = pt(i, 0); a.line(p[0] * 0.95 + cx * 0.05, p[1] * 0.95 + cy * 0.05, p[0], p[1], 'EQUIP-DETAIL'); } a.outline('EQUIP-HIDDEN');
      a.log('Added the two flange rings, zigzag diagonals with vertical posts, ring clips and three padded stand posts (plan and 3D).');
    } }),

  // ===================================================== ground =====================================================
  fam({ cat: 'aerospace/ground', title: 'Generic hydraulic tripod aircraft jack',
    desc: (v) => `Tripod jack for lifting ${v.t} tons at ${v.ft} ft extended: a central ram with a padded saddle head, a collar ring, three telescoping legs with footpads, a cross-brace triangle and a pump handle socket on the collar.`,
    vs: [[3, 4], [5, 5], [10, 6], [15, 7], [25, 8]].map(([t, ft]) => { const H = ft * 304.8, rf = H * 0.42, W = 2 * (rf + H * 0.07) + 40; return [`${t} ton, ${ft} ft`, W / IN, W / IN, H / IN, 0, { t, ft, rf, H }]; }),
    build: (a, v) => {
      const { rf, H } = v, cx = a.cx, cy = a.cy, z = a.Z0, th = [PI / 2, PI / 2 + 2 * PI / 3, PI / 2 + 4 * PI / 3], ch = z + H * 0.6, rc = H * 0.06;
      a.cyl(cx, cy, z + H * 0.4, ch, H * 0.035, 14); a.cyl(cx, cy, ch, z + H * 0.9, H * 0.028, 14); a.cyl(cx, cy, z + H * 0.9, z + H * 0.93, H * 0.075, 20); a.cone(cx, cy, z + H * 0.93, z + H * 0.97, H * 0.06, H * 0.045, 18); a.cyl(cx, cy, z + H * 0.97, z + H, H * 0.07, 18);
      a.cyl(cx, cy, ch - 70, ch + 70, rc * 1.45, 24); ring3(a, [cx, cy, ch], [0, 0, 1], rc * 1.5, H * 0.008, 24);
      const feet = th.map((g) => [cx + m.cos(g) * rf, cy + m.sin(g) * rf]); const jt = th.map((g) => [cx + m.cos(g) * rc * 1.45, cy + m.sin(g) * rc * 1.45]);
      th.forEach((g, i) => { a.tube([[jt[i][0], jt[i][1], ch], [feet[i][0], feet[i][1], z + 45]], [H * 0.02, H * 0.016], 8); a.cyl(feet[i][0], feet[i][1], z, z + 45, H * 0.05, 14);
        const lp = (f) => [jt[i][0] + (feet[i][0] - jt[i][0]) * f, jt[i][1] + (feet[i][1] - jt[i][1]) * f, ch + (z + 45 - ch) * f]; ring3(a, lp(0.4), unit([feet[i][0] - jt[i][0], feet[i][1] - jt[i][1], z + 45 - ch]), H * 0.024, H * 0.006, 12); });
      const lp2 = (i, f) => [jt[i][0] + (feet[i][0] - jt[i][0]) * f, jt[i][1] + (feet[i][1] - jt[i][1]) * f, ch + (z + 45 - ch) * f]; a.tube([lp2(0, 0.55), lp2(1, 0.55), lp2(2, 0.55), lp2(0, 0.55)], [H * 0.008, H * 0.008, H * 0.008, H * 0.008], 5);
      a.cyl(cx + rc * 1.45, cy, ch - 30, ch + 30, H * 0.012, 8); a.tube([[cx + rc * 1.45, cy, ch], [cx + rc * 3.2, cy, ch - H * 0.05]], [H * 0.01, H * 0.01], 6);
      a.circ(cx, cy, H * 0.075, 'EQUIP'); a.circ(cx, cy, rc * 1.45, 'EQUIP-DETAIL'); feet.forEach(([x, y]) => { a.circ(x, y, H * 0.05, 'EQUIP'); a.line(cx, cy, x, y, 'EQUIP-DETAIL'); }); a.poly([...feet, feet[0]], 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the central ram and padded saddle head, the collar ring, three telescoping legs with footpads, the cross-brace triangle and the pump handle socket (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/ground', title: 'Generic A-frame engine hoist on casters',
    desc: (v) => `Workshop hoist rated for ${v.t} tons: two A-frames with cross straps joined by an I-beam at the apex, a hoist trolley with a body, a hanging chain and a hook, floor skids tying each pair of feet, and four casters.`,
    vs: [[2, 8.5], [4, 10], [6, 11.5], [10, 13], [15, 14.5]].map(([t, ft]) => { const H = ft * 304.8, sp = H * 0.95, dp = H * 0.75; return [`${t} ton, ${ft} ft`, (sp + 240) / IN, (dp + 160) / IN, H / IN, 0, { t, ft, sp, dp }]; }),
    build: (a, v) => {
      const { sp, dp } = v, H = a.H, cx = a.cx, cy = a.cy, z = a.Z0, za = z + H - 140, zf = z + 170, tw = H * 0.018;
      for (const sx of [-1, 1]) { const x = cx + sx * sp / 2; for (const sy of [-1, 1]) { a.tube([[x, cy + sy * dp / 2, zf], [x, cy + sy * 90, za - 110]], [tw, tw * 0.85], 8); a.caster(x, cy + sy * dp / 2, 170); }
        a.box(x - 60, cy - dp / 2 - 40, zf - 30, x + 60, cy + dp / 2 + 40, zf + 40); a.tube([[x, cy - dp * 0.32, zf + (za - zf) * 0.3], [x, cy + dp * 0.32, zf + (za - zf) * 0.3]], [tw * 0.45, tw * 0.45], 6); a.box(x - 100, cy - 140, za - 130, x + 100, cy + 140, za - 100); }
      a.box(cx - sp / 2 - 200, cy - 22, za - 10, cx + sp / 2 + 200, cy + 22, za + 140 * 0.6); a.box(cx - sp / 2 - 200, cy - 110, za - 100, cx + sp / 2 + 200, cy + 110, za - 60 - 10 + 30); a.box(cx - sp / 2 - 200, cy - 110, za + 40, cx + sp / 2 + 200, cy + 110, za + 80);
      a.box(cx - sp / 2 - 200, cy - 110, za + 78, cx - sp / 2 - 150, cy + 110, za + 78 + 20);
      const tx = cx + sp * 0.12; a.box(tx - 150, cy - 130, za - 250, tx + 150, cy + 130, za - 100); a.box(tx - 60, cy + 130, za - 230, tx + 60, cy + 210, za - 130); a.tube([[tx, cy, za - 250], [tx, cy, za - H * 0.38]], [8, 8], 5); ring3(a, [tx, cy, za - H * 0.38], [0, 1, 0], 40, 10, 14); a.tube([[tx, cy, za - H * 0.38 - 36], [tx + 30, cy, za - H * 0.38 - 90], [tx, cy, za - H * 0.38 - 120]], [14, 12, 8], 6);
      a.rect(cx - sp / 2 - 120, cy - dp / 2 - 40, cx - sp / 2 + 120, cy + dp / 2 + 40, 'EQUIP'); a.rect(cx + sp / 2 - 120, cy - dp / 2 - 40, cx + sp / 2 + 120, cy + dp / 2 + 40, 'EQUIP'); a.line(cx - sp / 2 - 200, cy, cx + sp / 2 + 200, cy, 'EQUIP-DETAIL'); a.rect(tx - 150, cy - 130, tx + 150, cy + 130, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the two A-frames with cross straps and floor skids, the apex I-beam, the hoist trolley with chain and hook and four casters (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/ground', title: 'Generic mobile maintenance stand with stair and guarded deck',
    desc: (v) => `Rolling access stand with a ${v.ft} ft high deck, 6 ft by 4 ft: four braced posts, a guarded platform, a straight stair of ${v.n} treads with handrails on both sides, four casters with brakes and two outriggers.`,
    vs: [4, 6, 8, 10, 12].map((ft) => { const ph = ft * 304.8, n = Math.round(ph / 190), W = 1829 + n * 250 + 460, D = 1219 + 500; return [`${ft} ft deck`, W / IN, D / IN, (ph + 1050 + 40) / IN, 0, { ft, n, ph }]; }),
    build: (a, v) => {
      const { n, ph } = v, z = a.Z0, cy = a.cy, x0 = a.X0 + 230, x1 = x0 + 1829, y0 = cy - 610, y1 = cy + 610, zd = z + 160 + ph - 160;
      a.box(x0, y0, zd - 70, x1, y1, zd); a.box(x0, y0, zd - 140, x1, y0 + 50, zd - 70); a.box(x0, y1 - 50, zd - 140, x1, y1, zd - 70);
      for (const [x, y] of [[x0 + 40, y0 + 40], [x1 - 40, y0 + 40], [x1 - 40, y1 - 40], [x0 + 40, y1 - 40]]) { a.tube([[x, y, z + 150], [x, y, zd - 70]], [34, 34], 8); a.caster(x, y, 150); a.box(x - 60, y - 60, z + 130, x + 60, y + 60, z + 160); }
      braceXZ(a, x0 + 40, x1 - 40, y0 + 40, z + 200, zd - 140, 14); braceXZ(a, x0 + 40, x1 - 40, y1 - 40, z + 200, zd - 140, 14); braceYZ(a, x0 + 40, y0 + 40, y1 - 40, z + 200, zd - 140, 14); braceYZ(a, x1 - 40, y0 + 40, y1 - 40, z + 200, zd - 140, 14);
      a.tube([[x0 + 40, y0 - 120, z + 140], [x0 + 40, y0 + 40, z + 700]], [24, 24], 6); a.tube([[x0 + 40, y1 + 120, z + 140], [x0 + 40, y1 - 40, z + 700]], [24, 24], 6); a.box(x0 + 40 - 70, y0 - 190, z + 120, x0 + 40 + 70, y0 - 100, z + 150); a.box(x0 + 40 - 70, y1 + 100, z + 120, x0 + 40 + 70, y1 + 190, z + 150);
      const sx0 = x1, tr = 250, rise = ph / n; for (let i = 0; i < n; i++) a.box(sx0 + i * tr, cy - 480, z + ph - rise * (i + 1) + 150 - 10, sx0 + (i + 1) * tr + 10, cy + 480, z + ph - rise * (i + 1) + 150 + 25);
      for (const s of [-1, 1]) { const yy = cy + s * 500; a.tube([[sx0, yy, zd - 50], [sx0 + n * tr, yy, z + 150]], [30, 30], 6); a.tube([[sx0, yy, zd + 1000], [sx0 + n * tr, yy, z + 150 + 1000]], [18, 18], 6); a.tube([[sx0, yy, zd + 520], [sx0 + n * tr, yy, z + 150 + 520]], [12, 12], 5); a.tube([[sx0, yy, zd], [sx0, yy, zd + 1000]], [18, 18], 6); a.tube([[sx0 + n * tr, yy, z + 150], [sx0 + n * tr, yy, z + 1150]], [18, 18], 6); }
      const P = [[x0, y0], [x1, y0]], hh = 1050; for (const k of [hh, hh * 0.5]) { a.tube([[x1, y0 + 620 - 620 + 0, zd + k], [x0, y0, zd + k], [x0, y1, zd + k], [x1, y1, zd + k]], Array(4).fill(16), 5); } for (const [x, y] of [[x0, y0], [x0, y1], [x1, y0], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]]) a.tube([[x, y, zd], [x, y, zd + hh]], [16, 16], 5);
      a.rect(x0, y0, x1, y1, 'EQUIP'); a.rect(sx0, cy - 480, sx0 + n * tr, cy + 480, 'EQUIP'); for (let i = 1; i < n; i++) a.line(sx0 + i * tr, cy - 480, sx0 + i * tr, cy + 480, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the braced posts with casters and outriggers, the guarded deck, the straight stair with treads and double handrails (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/ground', title: 'Generic softwall cleanroom tent with filter fan units',
    desc: (v) => `Softwall cleanroom ${v.w} ft by ${v.l} ft and 9 ft high on a tube frame: back and side curtain walls with clear viewing strips, the front open between strip-curtain doors, ${v.f} filter fan units on the roof beams and a ground frame.`,
    vs: [[8, 8], [10, 12], [12, 16], [16, 20], [20, 28]].map(([w, l]) => ({ w, l, f: Math.max(1, Math.round((w * l) / 70)) })).map((o) => [`${o.w} ft by ${o.l} ft`, o.w * 12 + 8, o.l * 12 + 8, 108 + 22, 0, o]),
    build: (a, v) => {
      const z = a.Z0, W = v.w * 304.8, L = v.l * 304.8, x0 = a.X0 + 100, x1 = x0 + W, yb = a.YB - 100, yf = yb - L, zh = z + 2743, t = 30;
      for (const [x, y] of [[x0, yf], [x1, yf], [x0, yb], [x1, yb], [(x0 + x1) / 2, yb], [x0, (yf + yb) / 2], [x1, (yf + yb) / 2]]) { a.tube([[x, y, z + 40], [x, y, zh]], [t, t], 8); a.box(x - 80, y - 80, z, x + 80, y + 80, z + 40); }
      a.tube([[x0, yf, z + 60], [x1, yf, z + 60], [x1, yb, z + 60], [x0, yb, z + 60], [x0, yf, z + 60]], Array(5).fill(25), 5); a.tube([[x0, yf, zh], [x1, yf, zh], [x1, yb, zh], [x0, yb, zh], [x0, yf, zh]], Array(5).fill(28), 6);
      const nb = Math.max(2, Math.round(L / 1500)); for (let i = 1; i < nb; i++) { const y = yf + (L * i) / nb; a.tube([[x0, y, zh], [x1, y, zh]], [24, 24], 6); }
      a.box(x0 - 4, yb - 4, z + 60, x1 + 4, yb + 4, zh); for (const x of [x0, x1]) { a.box(x - 4, yf, z + 60, x + 4, yb, zh); a.box(x - 6, yf + L * 0.25, z + 1100, x + 6, yf + L * 0.75, z + 2100); }
      const dw = m.min(W * 0.4, 1300); for (const [xa, xb] of [[x0, (x0 + x1) / 2 - dw / 2], [(x0 + x1) / 2 + dw / 2, x1]]) for (let k = 0; k < 4; k++) a.box(xa + ((xb - xa) * k) / 4 + 6, yf - 2, z + 60, xa + ((xb - xa) * (k + 1)) / 4 - 6, yf + 4, zh - 70);
      a.box(x0, yf - 4, zh - 70, x1, yf + 4, zh);
      for (let i = 0; i < v.f; i++) { const cols = m.max(1, m.round(W / 1500)), r = i % cols, c = m.floor(i / cols), fx = x0 + (W * (r + 0.5)) / cols, fy = yf + (L * (c + 0.5)) / m.ceil(v.f / cols); a.box(fx - 610, fy - 305, zh + 30, fx + 610, fy + 305, zh + 280); a.box(fx - 560, fy - 255, zh + 280, fx + 560, fy + 255, zh + 300); for (let g = -2; g <= 2; g++) a.box(fx - 520, fy + g * 90 - 8, zh + 300, fx + 520, fy + g * 90 + 8, zh + 320); a.rect(fx - 610, fy - 305, fx + 610, fy + 305, 'EQUIP-DETAIL'); }
      a.rect(x0, yf, x1, yb, 'EQUIP'); a.line(x0, yf, (x0 + x1) / 2 - dw / 2, yf, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the tube frame with base plates and ground frame, curtain walls with viewing strips, strip-curtain doors and the filter fan units on the roof beams (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/ground', title: 'Generic shock-isolated satellite shipping container',
    desc: (v) => `Reusable transport case ${v.len} ft long: skid runners with fork pockets, a base tray on four isolator mounts, a ribbed lid with a seal step, ${v.lat} toggle latches, end handles, a pressure relief valve and a data plate.`,
    vs: [3, 4, 5, 6, 8].map((len) => ({ len, lat: len < 5 ? 4 : len < 7 ? 6 : 8 })).map((o) => [`${o.len} ft case`, o.len * 12, o.len * 12 * 0.55, o.len * 12 * 0.5, 0, o]),
    build: (a, v) => {
      const W = a.W, D = a.D, H = a.H, z = a.Z0, cx = a.cx, cy = a.cy, x0 = a.X0, x1 = a.X1, y0 = a.YF, y1 = a.YB, rh = H * 0.14, tH = H * 0.56;
      for (const s of [-1, 1]) a.box(cx + s * D * 0.0 - 0, y0 + 0, z, cx, y0, z); // placeholder no-op
      for (const yy of [y0 + D * 0.08, y1 - D * 0.08 - 120]) a.box(x0, yy, z, x1, yy + 120, z + rh);
      a.box(x0, y0, z + rh, x1, y1, z + rh + 40);
      for (const [fx, fy] of [[0.15, 0.2], [0.85, 0.2], [0.85, 0.8], [0.15, 0.8]]) { const px = x0 + W * fx, py = y0 + D * fy; a.cyl(px, py, z + rh + 40, z + rh + 130, 38, 10); a.cyl(px, py, z + rh + 130, z + rh + 150, 55, 10); }
      const zt0 = z + rh + 150; a.box(x0 + W * 0.02, y0 + D * 0.02, zt0, x1 - W * 0.02, y1 - D * 0.02, z + tH);
      a.box(x0, y0, z + tH, x1, y1, z + tH + H * 0.04); const zl = z + tH + H * 0.04; a.box(x0 + W * 0.01, y0 + D * 0.01, zl, x1 - W * 0.01, y1 - D * 0.01, z + H - 30);
      for (let i = 1; i < 6; i++) { const rx = x0 + (W * i) / 6; a.box(rx - 20, y0 + D * 0.01 - 10, zl, rx + 20, y1 - D * 0.01 + 10, z + H); }
      a.box(x0 + W * 0.01, y0 + D * 0.01 - 10, z + H - 40, x1 - W * 0.01, y0 + D * 0.01 + 20, z + H); a.box(x0 + W * 0.01, y1 - D * 0.01 - 20, z + H - 40, x1 - W * 0.01, y1 - D * 0.01 + 10, z + H);
      for (let i = 0; i < v.lat / 2; i++) { const lx = x0 + (W * (i + 0.5)) / (v.lat / 2); for (const yy of [y0, y1]) { const s = yy === y0 ? -1 : 1; a.box(lx - 60, yy - (s < 0 ? 24 : -4), z + tH - 70, lx + 60, yy + (s < 0 ? -4 : 24), z + tH + 90); } }
      for (const [xx, s] of [[x0, -1], [x1, 1]]) { a.tube([[xx, cy - D * 0.12, z + H * 0.72], [xx + s * 80, cy - D * 0.12, z + H * 0.72], [xx + s * 80, cy + D * 0.12, z + H * 0.72], [xx, cy + D * 0.12, z + H * 0.72]], Array(4).fill(14), 5); }
      a.cyl(x0 + W * 0.2, cy, z + H - 20, z + H + 0, 5, 6); a.cyl(x1 - W * 0.18, y0 + D * 0.5, z + H - 30, z + H, 38, 10); a.box(x0 + W * 0.45, y0 - 6, z + tH - 160, x0 + W * 0.55, y0 + 6, z + tH - 60);
      a.rect(x0, y0, x1, y1, 'EQUIP'); a.rect(x0 + W * 0.01, y0 + D * 0.01, x1 - W * 0.01, y1 - D * 0.01, 'EQUIP-DETAIL'); for (let i = 1; i < 6; i++) a.line(x0 + (W * i) / 6, y0 + D * 0.01, x0 + (W * i) / 6, y1 - D * 0.01, 'EQUIP-DETAIL'); a.circ(x1 - W * 0.18, cy, 38, 'EQUIP-DETAIL');
      a.log('Added the skid runners and fork pockets, the isolator mounts, the base tray, the ribbed lid with seal step, toggle latches, end handles, relief valve and data plate (plan and 3D).');
    } }),

  fam({ cat: 'aerospace/ground', title: 'Generic cryogenic servicing cart with tank and hose reel',
    desc: (v) => `Two-wheel servicing cart with a ${v.l} litre horizontal tank on a ladder frame: a dished-end tank with weld band and top fill nozzle, a pump and motor behind it, a gauge panel with valve handwheels, a hose reel with a hose coil, a ground reel, a tow bar with eye and a jockey leg.`,
    vs: [60, 120, 250, 400, 600].map((l) => { const R = m.cbrt((l * 1e6) / (PI * 3.2)), Lt = 3.2 * R, W = Lt + R * 0.8 + 1500 + 200, D = 2 * R + 560 + 300, H = 330 + 2 * R + 520; return [`${l} litre`, W / IN, D / IN, H / IN, 0, { l, R, Lt }]; }),
    build: (a, v) => {
      const { R, Lt } = v, z = a.Z0, cy = a.cy, x0 = a.X0 + 110, zf = z + 330, zc = zf + 120 + R, wr = 250, xw = x0 + Lt * 0.62 + 600;
      a.box(x0, cy - R * 0.9, zf, x0 + Lt + R * 0.8 + 1300, cy - R * 0.9 + 70, zf + 90); a.box(x0, cy + R * 0.9 - 70, zf, x0 + Lt + R * 0.8 + 1300, cy + R * 0.9, zf + 90);
      for (const xx of [x0 + 40, x0 + Lt * 0.5, x0 + Lt + R * 0.8 + 1260]) a.box(xx - 40, cy - R * 0.9, zf, xx + 40, cy + R * 0.9, zf + 90);
      const tx0 = x0 + R * 0.4 + 40, tx1 = tx0 + Lt; a.xcyl(tx0, tx1, cy, zc, R, 28); a.ell(tx0, cy, zc, R * 0.4, R, R, 10, 6); a.ell(tx1, cy, zc, R * 0.4, R, R, 10, 6); a.xcyl((tx0 + tx1) / 2 - 20, (tx0 + tx1) / 2 + 20, cy, zc, R * 1.012, 28);
      for (const xx of [tx0 + Lt * 0.2, tx1 - Lt * 0.2]) { a.box(xx - 70, cy - R * 0.85, zf + 90, xx + 70, cy + R * 0.85, zc - R * 0.75); saddleX(a, xx, 140, R, zc, cy, zf + 90, 10); }
      a.cyl(tx0 + Lt * 0.35, cy, zc + R - 6, zc + R + 150, R * 0.13, 14); a.cyl(tx0 + Lt * 0.35, cy, zc + R + 150, zc + R + 185, R * 0.17, 14); a.tube([[tx0 + Lt * 0.7, cy, zc + R - 6], [tx0 + Lt * 0.7, cy, zc + R + 220], [tx0 + Lt * 0.7 + 150, cy, zc + R + 260]], [20, 20, 20], 8);
      const px = tx1 + R * 0.4 + 80; a.box(px, cy - 260, zf + 90, px + 560, cy + 260, zf + 520); a.xcyl(px + 560, px + 960, cy, zf + 300, 150, 16); a.box(px + 20, cy - 250, zf + 520, px + 540, cy + 250, zf + 560);
      a.box(px + 20, cy - R * 0.45 - 330, zf + 590 - 590 + 90, px + 380, cy - R * 0.45 - 20, zf + 560);
      const rx = px + 1020; ring3(a, [rx, cy + R * 0.9 - 40 + 40, zf + 560], [0, 1, 0], 230, 28, 20); ring3(a, [rx, cy + R * 0.9 + 40, zf + 560], [0, 1, 0], 230, 28, 20); a.ycyl(cy + R * 0.9 - 60, cy + R * 0.9 + 100, rx, zf + 560, 70, 12); for (let k = 0; k < 4; k++) ring3(a, [rx, cy + R * 0.9 + 20, zf + 560], [0, 1, 0], 120 + k * 28, 12, 14); a.box(rx - 12, cy + R * 0.9 - 20, zf + 90, rx + 12, cy + R * 0.9 + 80, zf + 330);
      a.box(tx1 - 120, cy - R - 22, zc - 300, tx1 + 330, cy - R - 10, zc + 300); for (const [gx, gz] of [[0, 160], [200, 160], [100, -140]]) a.cyl(tx1 - 40 + gx, cy - R - 24, zc + gz - 40, zc + gz + 40, 40, 12); a.ycyl(cy - R - 80, cy - R - 24, tx1 + 270, zc - 150, 55, 12);
      for (const s of [-1, 1]) { a.xcyl(x0 + Lt * 0.62 + 700 - 90, x0 + Lt * 0.62 + 700 + 90, cy + s * (R * 0.9 + 100), zf - 80, wr + 60 - 60, 20); a.xcyl(x0 + Lt * 0.62 + 700 - 120, x0 + Lt * 0.62 + 700 + 120, cy + s * (R * 0.9 + 100), zf - 80, 70, 10); }
      a.xcyl(x0 + Lt * 0.62 + 700, x0 + Lt * 0.62 + 700 + 1, cy, zf - 80, 1, 3); a.tube([[xw - 10, cy - R * 0.9 - 100, zf - 80], [xw - 10, cy + R * 0.9 + 100, zf - 80]], [30, 30], 8);
      a.tube([[x0, cy - R * 0.5, zf + 40], [x0 - 110, cy, zf + 60]], [24, 24], 6); a.tube([[x0, cy + R * 0.5, zf + 40], [x0 - 110, cy, zf + 60]], [24, 24], 6); ring3(a, [x0 - 100, cy, zf + 60], [1, 0, 0], 44, 14, 12);
      a.cyl(x0 + 150, cy, zf - 220, zf, 26, 8); a.box(x0 + 70, cy - 80, zf - 250, x0 + 230, cy + 80, zf - 215);
      a.rect(tx0 - R * 0.4, cy - R, tx1 + R * 0.4, cy + R, 'EQUIP'); a.rect(px, cy - 260, px + 960, cy + 260, 'EQUIP-DETAIL'); a.circ(rx, cy + R * 0.9 + 20, 230, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.rect(xw - 150, cy + s * (R * 0.9 + 100) - 45, xw + 150, cy + s * (R * 0.9 + 100) + 45, 'EQUIP-DETAIL'); a.circ(x0 + 150, cy, 80, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the ladder frame, tank with dished heads and fill nozzle, saddles, pump and motor, gauge panel with handwheels, hose reel, two wheels, tow bar and jockey leg (plan and 3D).');
    } }),
];
export default FAMS;
