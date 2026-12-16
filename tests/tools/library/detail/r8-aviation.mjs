/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, aviation: more aircraft kinds, ground support, airfield, hangar and rescue equipment not drawn in round 5. Original geometry; scale shapes, not particular aircraft or vehicles. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, FT = 304.8, m = Math;
const R2 = (n) => m.round(n * 10) / 10;

// ------------------------------------------------------------------------------------------ helpers
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a wheel on a lateral axle at (x, y), radius r resting on the floor (or at height zc), width w */
function whl(a, x, y, r, w = 150, zc = null) { const z = zc ?? a.Z0 + r; a.xcyl(x - w / 2, x + w / 2, y, z, r, 16); a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL'); a.xcyl(x - w / 2 - 4, x + w / 2 + 4, y, z, r * 0.45, 10); }
function wheelPairs(a, ys, r, w = 150, inset = 10) { for (const y of ys) for (const sx of [a.X0 + inset + w / 2, a.X1 - inset - w / 2]) whl(a, sx, y, r, w); }
/** a post-and-rail from (x0,y0) to (x1,y1) */
function rail(a, x0, y0, x1, y1, z0, z1, t = 14, posts = 3) {
  a.tube([[x0, y0, z1], [x1, y1, z1]], [t, t], 6);
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 0.8, t * 0.8], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** a lattice of cross braces between two x positions on a y plane */
function brace(a, x0, x1, y, z0, z1, t = 10) { a.tube([[x0, y, z0], [x1, y, z1]], [t, t], 5); a.tube([[x1, y, z0], [x0, y, z1]], [t, t], 5); }
/** a truck front: frame rails, cab block with hood, windscreen, bumper, lamps and wheel pairs. o: cabL, cabH, ground, wr, axles, nose */
function cabTruck(a, o) {
  const { X0, X1, YF, YB, Z0, cx, W } = a, gz = Z0 + (o.ground ?? 450);
  a.box(X0 + 110, YF + 60, gz, X1 - 110, YB - 40, gz + 260);
  const nose = o.nose ?? 650;
  a.box(X0 + 80, YF + nose, gz + 140, X1 - 80, YF + o.cabL, Z0 + o.cabH); a.box(X0 + 120, YF + 30, gz + 140, X1 - 120, YF + nose, gz + 800);
  a.frame(X0 + 140, Z0 + o.cabH * 0.55, X1 - 140, Z0 + o.cabH - 160, YF + nose - 6, YF + nose + 20, 40);
  for (const sx of [-1, 1]) { a.box(cx + sx * (W / 2 - 80) - 8, YF + nose + 300, Z0 + o.cabH * 0.55, cx + sx * (W / 2 - 80) + 8, YF + o.cabL - 200, Z0 + o.cabH - 160); a.box(cx + sx * (W / 2 + 10) - 12, YF + nose + 120, Z0 + o.cabH * 0.6, cx + sx * (W / 2 + 10) + 12, YF + nose + 200, Z0 + o.cabH * 0.6 + 400); }
  a.box(X0 + 60, YF, gz, X1 - 60, YF + 70, gz + 220); for (const sx of [-1, 1]) a.box(cx + sx * (W / 2 - 330) - 110, YF + 22, gz + 480, cx + sx * (W / 2 - 330) + 110, YF + 40, gz + 600);
  a.rect(X0 + 80, YF + 30, X1 - 80, YF + o.cabL, 'EQUIP-DETAIL'); a.line(X0 + 80, YF + nose, X1 - 80, YF + nose, 'EQUIP-DETAIL');
  wheelPairs(a, o.axles.map((y) => YF + y), o.wr, 300, 20);
  return a;
}
/** a beacon on a short stalk */
function beacon(a, x, y, z, r = 70) { a.cyl(x, y, z, z + r * 0.5, r * 0.6, 8); a.ell(x, y, z + r * 0.5, r, r, r * 0.9, 10, 5); a.circ(x, y, r, 'EQUIP-DETAIL'); }
/** a hose coil / reel drum on a lateral axle */
function reel(a, x0, x1, y, z, r) { a.xcyl(x0, x1, y, z, r, 14); a.xcyl(x0 - 10, x0 + 10, y, z, r * 1.25, 14); a.xcyl(x1 - 10, x1 + 10, y, z, r * 1.25, 14); a.xcyl(x0, x1, y, z, r * 0.4, 8); a.rect(x0, y - r, x1, y + r, 'EQUIP-DETAIL'); }
/** a small ladder on the Y-Z plane at x, from y0 (low) to y1 (high) */
function ladder(a, x, y0, z0, y1, z1, w = 400, rungs = 6) {
  for (const s of [-1, 1]) a.tube([[x + s * w / 2, y0, z0], [x + s * w / 2, y1, z1]], [12, 12], 5);
  for (let i = 0; i <= rungs; i++) { const f = i / rungs; a.box(x - w / 2, y0 + (y1 - y0) * f - 10, z0 + (z1 - z0) * f - 8, x + w / 2, y0 + (y1 - y0) * f + 10, z0 + (z1 - z0) * f + 8); }
  a.line(x - w / 2, y0, x - w / 2, y1, 'EQUIP-DETAIL'); a.line(x + w / 2, y0, x + w / 2, y1, 'EQUIP-DETAIL');
}
/** a stair run going up toward +Y... from (x, y0, z0) to (y1, z1) with width w and n treads, closed stringers */
function stairs(a, x, y0, z0, y1, z1, w, n) {
  prismX(a, [[y0, z0], [y1, z1 - 30], [y1, z1 - 90], [y0, z0 + 0.01 + 2]].slice(0, 4), x - w / 2 - 25, x - w / 2);
  prismX(a, [[y0, z0], [y1, z1 - 30], [y1, z1 - 90], [y0, z0 + 2]], x + w / 2, x + w / 2 + 25);
  for (let i = 0; i < n; i++) { const f = (i + 1) / n, y = y0 + (y1 - y0) * f, z = z0 + (z1 - z0) * f; a.box(x - w / 2, y - (y1 - y0) / n, z - 20, x + w / 2, y, z); }
  a.rect(x - w / 2 - 25, m.min(y0, y1), x + w / 2 + 25, m.max(y0, y1), 'EQUIP-DETAIL');
  for (let i = 1; i < n; i++) { const y = y0 + ((y1 - y0) * i) / n; a.line(x - w / 2, y, x + w / 2, y, 'EQUIP-DETAIL'); }
}

// ------------------------------------------------------------------------------------------ aircraft
/**
 * A generic aircraft: fuselage tube, wings, engines, tail and gear. Nose at −Y. o: fd (mm fuselage diameter), gear (mm), wing {r,c0,c1,sw}, eng 'wing'|'aft'|'prop'|'nose'|'wingnose'|'none',
 * ne (engines, 2 or 4), hi (high wing), tt (T-tail), st (fuselage stations), wt (wing thickness), er (engine radius), strut, fixed (fixed gear), tail (tailwheel), bogie, nowin, cargo, floats, winglet, twinprop.
 */
function plane(a, o) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W } = a, L = a.D, R = o.fd / 2, zc = Z0 + o.gear + R, S2 = W / 2;
  const st = o.st ?? [[0, 0.1], [0.025, 0.5], [0.07, 0.82], [0.12, 0.97], [0.18, 1], [0.6, 1], [0.78, 0.8], [0.92, 0.45], [1, 0.1]];
  a.tube(st.map(([f]) => [cx, YF + f * L, zc + (f > 0.6 ? ((f - 0.6) / 0.4) * R * 0.4 : 0)]), st.map(([, r]) => R * r), 20);
  a.ellp(cx, (YF + YB) / 2, R, L / 2); a.line(cx, YF, cx, YB, 'EQUIP-DETAIL');
  if (!o.nowin) for (const sx of [-1, 1]) a.box(cx + sx * (R * 0.97) - 4, YF + L * 0.22, zc + R * 0.18, cx + sx * (R * 0.97) + 4, YF + L * 0.62, zc + R * 0.32);
  a.box(cx - R * 0.65, YF + L * (o.nose ? 0.1 : 0.045), zc + R * 0.3, cx + R * 0.65, YF + L * (o.nose ? 0.14 : 0.075), zc + R * 0.62);
  if (o.cargo) { for (const sx of [-1, 1]) { a.box(cx + sx * R * 0.96 - 8, YF + L * 0.2, zc - R * 0.35, cx + sx * R * 0.96 + 8, YF + L * 0.31, zc + R * 0.55); } a.box(cx - R * 0.5, YF + L * 0.5, zc - R * 0.3, cx + R * 0.5, YF + L * 0.5 + 10, zc + R * 0.5); }
  // wings
  const w = o.wing, wt = o.wt ?? 90, yr = YF + L * w.r, zw = o.hi ? zc + R * 0.85 : zc - R * 0.55, sweep = w.sw * L;
  for (const s of [-1, 1]) {
    const pts = [[cx + s * R * 0.8, yr], [cx + s * S2, yr + sweep], [cx + s * S2, yr + sweep + w.c1 * L], [cx + s * R * 0.8, yr + w.c0 * L]];
    a.prism(s > 0 ? pts : pts.slice().reverse(), zw, zw + wt);
    a.poly(pts);
    if (o.winglet) a.box(cx + s * S2 - 14, yr + sweep, zw + wt, cx + s * S2, yr + sweep + w.c1 * L, zw + wt + 420);
    if (o.strut) a.tube([[cx + s * R * 0.7, yr + w.c0 * L * 0.5, zc - R * 0.75], [cx + s * S2 * 0.5, yr + (sweep + w.c0 * L) * 0.5, zw]], [16, 16], 6);
    if (o.floats) { const fx = cx + s * R * 2.4; a.ell(fx, YF + L * 0.5, Z0 + 250, 260, L * 0.3, 250, 12, 7); a.ellp(fx, YF + L * 0.5, 260, L * 0.3); a.tube([[cx + s * R * 0.7, yr + 400, zc - R * 0.6], [fx, YF + L * 0.4, Z0 + 400]], [16, 16], 6); a.tube([[cx + s * R * 0.7, yr + 400, zc - R * 0.6], [fx, YF + L * 0.6, Z0 + 400]], [16, 16], 6); }
  }
  // engines
  const er = o.er ?? R * 0.32;
  if (o.eng === 'wing' || o.eng === 'prop') {
    const xs = o.ne === 4 ? [0.33, 0.62] : [0.38];
    for (const f of xs) for (const s of [-1, 1]) {
      const x = cx + s * S2 * f, y0 = yr + sweep * f - er * (o.eng === 'prop' ? 1.8 : 2.8), len = er * (o.eng === 'prop' ? 5.5 : 5), zE = o.hi ? zw - er * 0.2 : zw - er * 1.1;
      a.tube([[x, y0, zE], [x, y0 + len * 0.15, zE], [x, y0 + len * 0.9, zE], [x, y0 + len, zE]], [er * 0.85, er, er, er * 0.5], 16);
      a.box(x - 20, y0 + len * 0.25, o.hi ? zE : zE + er * 0.5, x + 20, y0 + len * 0.85, o.hi ? zw : zw + 5);
      a.rect(x - er, y0, x + er, y0 + len, 'EQUIP'); a.circ(x, y0, er, 'EQUIP-DETAIL');
      if (o.eng === 'prop') { const pr = er * 2.0; a.box(x - 25, y0 - 40, zE - pr, x + 25, y0 - 10, zE + pr); a.box(x - pr, y0 - 40, zE - 25, x + pr, y0 - 10, zE + 25); a.ell(x, y0 - 40, zE, 70, 70, 70, 8, 5); a.line(x - pr, y0 - 25, x + pr, y0 - 25, 'EQUIP-DETAIL'); }
    }
  } else if (o.eng === 'aft') {
    for (const s of [-1, 1]) { const x = cx + s * (R + er * 0.9), y0 = YF + L * 0.62, len = er * 5.2, zE = zc + R * 0.35; a.tube([[x, y0, zE], [x, y0 + len * 0.2, zE], [x, y0 + len * 0.9, zE], [x, y0 + len, zE]], [er * 0.8, er, er, er * 0.45], 14); a.box(x - 18 * s, y0 + len * 0.2, zE - er * 0.2, cx + s * R * 0.7, y0 + len * 0.8, zE + er * 0.2); a.rect(x - er, y0, x + er, y0 + len, 'EQUIP'); a.circ(x, y0, er, 'EQUIP-DETAIL'); }
  }
  if (o.eng === 'nose') {   // a cowl and a two-blade propeller at the nose
    const cl = L * 0.12; a.cone(cx, YF + 70, zc, zc + 0.01, 1, 1, 3);
    a.ycyl(YF + 70, YF + 70 + cl, cx, zc, R * 0.85, 16); a.ell(cx, YF + 80, zc, R * 0.3, 90, R * 0.3, 10, 5);
    const pr = o.pr ?? R * 1.5; a.box(cx - 30, YF + 20, zc - pr, cx + 30, YF + 48, zc + pr); a.line(cx - pr, YF + 30, cx + pr, YF + 30, 'EQUIP-DETAIL'); a.circ(cx, YF + 34, R * 0.85, 'EQUIP-DETAIL');
  }
  if (o.eng === 'wingnose') {  // two tractor props on the wings of a light twin
    for (const s of [-1, 1]) { const x = cx + s * S2 * 0.3, y0 = yr - 380, len = 1500, zE = zw + wt * 0.5; a.tube([[x, y0, zE], [x, y0 + 100, zE], [x, y0 + len, zE], [x, y0 + len + 300, zE]], [er * 0.8, er, er, er * 0.4], 12); a.rect(x - er, y0, x + er, y0 + len + 300); const pr = er * 2.6; a.box(x - 25, y0 - 40, zE - pr, x + 25, y0 - 12, zE + pr); a.ell(x, y0 - 30, zE, 60, 60, 60, 8, 5); a.line(x - pr, y0 - 25, x + pr, y0 - 25, 'EQUIP-DETAIL'); }
  }
  // tail: fin and stabilisers
  const fy0 = YB - L * 0.2, fy1 = YB - L * 0.03, zf0 = zc + R * 0.6, zTop = Z1;
  prismX(a, [[fy0 - L * 0.012, zf0 - 40], [fy1, zf0 - 40], [fy1, zTop - 20], [fy0 + (fy1 - fy0) * 0.35, zTop]], cx - 38, cx + 38);
  a.rect(cx - 38, fy0, cx + 38, fy1, 'EQUIP-DETAIL');
  const sz = o.tt ? zTop - 40 : zc + R * 0.55, ss = o.stab ?? S2 * 0.36, sy = YB - L * 0.13;
  for (const s of [-1, 1]) { const pts = [[cx + s * 30, sy], [cx + s * ss, sy + L * 0.04], [cx + s * ss, sy + L * 0.085], [cx + s * 30, sy + L * 0.105]]; a.prism(s > 0 ? pts : pts.slice().reverse(), sz, sz + 50); a.poly(pts); }
  // gear
  const gz = Z0 + o.gear;
  if (!o.floats) {
    const gr = o.gr ?? 330, gx = o.gx ?? R * 1.3;
    for (const s of [-1, 1]) {
      const x = cx + s * gx, y = yr + L * 0.075 + sweep * (gx / S2), ys = o.bogie ? [y - gr * 1.9, y, y + gr * 1.9] : [y];
      a.tube([[x, y, gz + gr * 0.5], [x, y, o.fixed ? zc - R * 0.4 : zw]], [28, 28], 8);
      for (const yy of ys) { a.xcyl(x - gr * 0.45, x + gr * 0.45, yy, Z0 + gr, gr, 16); a.rect(x - gr * 0.45, yy - gr, x + gr * 0.45, yy + gr, 'EQUIP-DETAIL'); }
    }
    if (o.tail) { a.tube([[cx, YB - L * 0.08, zc], [cx, YB - L * 0.08, Z0 + 100]], [14, 14], 6); a.xcyl(cx - 25, cx + 25, YB - L * 0.08, Z0 + 90, 90, 8); }
    else { a.tube([[cx, YF + L * 0.1, gz + 120], [cx, YF + L * 0.1, zc - R * 0.5]], [24, 24], 8); const nr = gr * 0.8; a.xcyl(cx - nr * 0.4, cx + nr * 0.4, YF + L * 0.1, Z0 + nr, nr, 14); }
  }
  a.log(o.log ?? 'Added the fuselage, cockpit and window bands, wings, engines, fin, tailplanes and landing gear (plan and 3D).');
}


const FAMS = [
  // ===================================================== aircraft =====================================================
  fam({ cat: 'aviation/aircraft', title: 'Generic non-rigid airship',
    desc: (v) => `Non-rigid airship shape, ${v.len} ft long: a streamlined gas envelope, a cruciform tail with four fins, a slung gondola with ${v.seats} seats and two engine pods with ducted propellers, resting on a single landing wheel.`,
    vs: [['60 ft, 2 seat gondola', 60, 2], ['90 ft, 6 seat gondola', 90, 6], ['130 ft, 12 seat gondola', 130, 12]].map(([l, len, seats]) => [l, m.round(len * 12 * 0.476), len * 12, m.round(len * 12 * 0.476), 0, { len, seats }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W } = a, L = a.D, R = W / 2 / 1.4, zc = Z0 + 1.4 * R, cy = (YF + YB) / 2;
      a.outline(); a.ell(cx, cy, zc, R, L / 2, R, 28, 14); a.ellp(cx, cy, R, L / 2); a.line(cx, YF, cx, YB, 'EQUIP-DETAIL');
      for (let i = 1; i < 6; i++) { const y = YF + L * (0.12 + i * 0.13); a.line(cx - R * 0.9, y, cx + R * 0.9, y, 'EQUIP-DETAIL'); }
      // cruciform tail
      const yt0 = YB - L * 0.24, yt1 = YB - L * 0.03;
      for (const s of [-1, 1]) {
        prismX(a, [[yt0, zc + s * R * 0.7], [yt1 - L * 0.01, zc + s * R * 1.4], [yt1 + L * 0.01, zc + s * R * 1.4], [yt1 + L * 0.01, zc + s * R * 0.3]], cx - 20, cx + 20);
        const pts = [[cx + s * R * 0.7, yt0], [cx + s * R * 1.4, yt1 - L * 0.01], [cx + s * R * 1.4, yt1 + L * 0.01], [cx + s * R * 0.3, yt1 + L * 0.01]];
        a.prism(s > 0 ? pts : pts.slice().reverse(), zc - 20, zc + 20); a.poly(pts, 'EQUIP-DETAIL');
      }
      // gondola
      const gl = L * 0.14, gy = cy - gl / 2 - L * 0.04, gz1 = zc - R * 0.88, gz0 = gz1 - R * 0.34;
      a.ell(cx, gy + gl / 2, (gz0 + gz1) / 2, R * 0.22, gl / 2, R * 0.2, 14, 8); a.box(cx - R * 0.14, gy + gl * 0.1, gz0 + 30, cx + R * 0.14, gy + gl * 0.9, gz1 - 20);
      a.ell(cx, gy + gl * 0.2, (gz0 + gz1) / 2 + R * 0.04, R * 0.15, gl * 0.14, R * 0.1, 10, 6); a.ellp(cx, gy + gl / 2, R * 0.22, gl / 2, 'EQUIP-DETAIL');
      a.cyl(cx, gy + gl / 2, Z0 + 30, gz0 + 40, 26, 8); a.xcyl(cx - 60, cx + 60, gy + gl / 2, Z0 + 140 + 0, 140, 12); a.rect(cx - 60, gy + gl / 2 - 140, cx + 60, gy + gl / 2 + 140, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) { const x = cx + s * R * 0.55, y = gy + gl / 2; a.tube([[cx + s * R * 0.12, y, gz1 - 20], [x, y, gz0 + 100]], [18, 18], 6); a.ycyl(y - 150, y + 150, x, gz0 + 100, 70, 10); a.circ(x, y - 150, 70, 'EQUIP-DETAIL'); a.rect(x - 70, y - 150, x + 70, y + 150); a.box(x - 12, y - 340, gz0 + 30, x + 12, y - 150, gz0 + 170); }
      a.log('Added the gas envelope with ballonet seams, cruciform tail fins, the slung gondola with cockpit glazing, two engine pods with propellers and the landing wheel (plan and 3D).');
    } }),

  fam({ cat: 'aviation/aircraft', title: 'Generic hot air balloon',
    desc: (v) => `Hot air balloon shape with a ${v.dia} ft wide tapered envelope drawn in gores, a skirt, eight suspension lines, a wicker-style passenger basket for ${v.pax} with a rim, a burner frame with two burners and fuel cylinders.`,
    vs: [['small, 45 ft envelope, 2 passenger', 45, 2, 1100], ['standard, 55 ft envelope, 6 passenger', 55, 6, 1600], ['large, 70 ft envelope, 12 passenger', 70, 12, 2200]].map(([l, dia, pax, bw]) => [l, dia * 12, dia * 12, m.round(dia * 12 * 1.5), 0, { dia, pax, bw }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a, R = W / 2 - 10, bw = v.bw, bh = 1000, zs = Z0 + bh + a.H * 0.12;
      a.circ(cx, cy, R, 'EQUIP'); a.outline('EQUIP-HIDDEN');
      const prof = [[0, 0.16], [0.08, 0.46], [0.2, 0.78], [0.36, 0.95], [0.52, 1], [0.68, 0.94], [0.82, 0.74], [0.93, 0.42], [1, 0.08]];
      const eh = Z1 - zs;
      a.tube(prof.map(([f]) => [cx, cy, zs + f * eh]), prof.map(([, r]) => R * r), 24);
      for (let i = 0; i < 12; i++) { const g = (i / 12) * m.PI * 2; a.line(cx, cy, cx + m.cos(g) * R, cy + m.sin(g) * R, 'EQUIP-DETAIL'); }
      a.circ(cx, cy, R * 0.55, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.18, 'EQUIP-DETAIL');
      // skirt (a short cylinder at the mouth)
      a.cone(cx, cy, zs - 380, zs + 40, R * 0.16, R * 0.17, 16);
      const hw = bw / 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { a.tube([[cx + sx * hw, cy + sy * hw * 0.8, Z0 + bh], [cx + sx * hw * 0.9, cy + sy * hw * 0.8, zs - 380]], [10, 10], 5); }
      for (const [sx, sy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { a.tube([[cx + sx * hw, cy + sy * hw * 0.8, Z0 + bh], [cx + sx * hw * 0.9, cy + sy * hw * 0.8, zs - 380]], [8, 8], 5); }
      // basket
      a.box(cx - hw, cy - hw * 0.8, Z0, cx + hw, cy + hw * 0.8, Z0 + bh); a.box(cx - hw - 25, cy - hw * 0.8 - 25, Z0 + bh - 90, cx + hw + 25, cy + hw * 0.8 + 25, Z0 + bh);
      for (let z = Z0 + 200; z < Z0 + bh - 100; z += 200) { a.box(cx - hw - 6, cy - hw * 0.8 - 6, z, cx + hw + 6, cy + hw * 0.8 + 6, z + 40); }
      a.rect(cx - hw, cy - hw * 0.8, cx + hw, cy + hw * 0.8, 'EQUIP'); a.rect(cx - hw + 80, cy - hw * 0.8 + 80, cx + hw - 80, cy + hw * 0.8 - 80, 'EQUIP-DETAIL');
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.cyl(cx + sx * (hw - 60), cy + sy * (hw * 0.8 - 60), Z0 + bh, zs - 520, 16, 6);
      a.tube([[cx - hw + 60, cy, zs - 520], [cx + hw - 60, cy, zs - 520]], [22, 22], 6);
      for (const sx of [-1, 1]) { a.cyl(cx + sx * hw * 0.5, cy, zs - 520, zs - 360, 40, 10); a.cone(cx + sx * hw * 0.5, cy, zs - 360, zs - 200, 60, 40, 10); a.circ(cx + sx * hw * 0.5, cy, 60, 'EQUIP-DETAIL'); }
      for (const sy of [-1, 1]) a.cyl(cx + hw * 0.55, cy + sy * hw * 0.5, Z0 + 60, Z0 + 460, 110, 12);
      a.log('Added the gored envelope, mouth skirt, suspension lines, the rimmed basket, burner frame with two burners and fuel cylinders (plan and 3D).');
    } }),

  fam({ cat: 'aviation/aircraft', title: 'Generic agricultural aircraft',
    desc: (v) => `Single-engine agricultural aircraft shape, ${v.len} ft long with a ${v.span} ft span: a low straight wing carrying a spray boom with nozzles, a hopper fairing ahead of the high cockpit, a nose engine with a propeller, a braced fin and a tail wheel.`,
    vs: [['piston, 28 ft', 28, 40], ['piston, 31 ft', 31, 50], ['turbine, 36 ft', 36, 58]].map(([l, len, span]) => [l, span * 12, len * 12, (len > 33 ? 11 : 9.5) * 12, 0, { len, span }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, W } = a, L = a.D, R = 600, zc = Z0 + 650 + R, yr = YF + L * 0.3;
      plane(a, { fd: 1200, gear: 650, hi: false, fixed: true, tail: true, eng: 'nose', nowin: true, nose: true, gr: 300, gx: 1250, wt: 150, pr: 1250, wing: { r: 0.3, c0: 0.12, c1: 0.1, sw: 0.0 }, stab: a.W * 0.15,
        st: [[0, 0.5], [0.05, 0.85], [0.14, 1], [0.4, 1], [0.7, 0.5], [0.9, 0.26], [1, 0.1]], log: 'Added the fuselage, hopper fairing and cockpit, low wing, nose engine and propeller, braced fin, tailplanes and tail wheel gear (plan and 3D).' });
      const zw = zc - R * 0.55;
      a.box(cx - R * 0.8, YF + L * 0.17, zc + R * 0.3, cx + R * 0.8, YF + L * 0.3, zc + R * 1.05); a.box(cx - R * 0.55, YF + L * 0.31, zc + R * 0.5, cx + R * 0.55, YF + L * 0.42, zc + R * 1.35);
      a.rect(cx - R * 0.8, YF + L * 0.17, cx + R * 0.8, YF + L * 0.3, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) {
        const y = yr + L * 0.14;
        a.tube([[cx + s * 700, y, zw - 70], [cx + s * (a.W / 2 - 200), y, zw - 70]], [14, 14], 6);
        for (let x = 900; x < a.W / 2 - 200; x += 340) a.cyl(cx + s * x, y, zw - 150, zw - 70, 12, 6);
        a.line(cx + s * 700, y, cx + s * (a.W / 2 - 200), y, 'EQUIP-DETAIL');
      }
      a.tube([[cx, YB - L * 0.17, zc + R * 0.6], [cx, YB - L * 0.12, zc + R * 0.05]], [12, 12], 6);
      a.log('Added the fuselage, hopper fairing and cockpit, low wing with spray boom and nozzles, nose engine and propeller, braced fin, tailplanes and tail wheel gear (plan and 3D).');
    } }),

  fam({ cat: 'aviation/aircraft', title: 'Generic hexacopter survey drone',
    desc: (v) => `Six-rotor unmanned survey aircraft, ${v.span} in across the rotor tips: a hexagonal centre body, six arms with motors and two-blade propeller discs, a battery pack, a belly gimbal with a camera ball and two landing skids.`,
    vs: [['compact, 30 in', 30], ['mid-size, 48 in', 48], ['large, 72 in', 72], ['heavy-lift, 100 in', 100]].map(([l, span]) => [l, span, span, m.round(span * 0.28), 0, { span }]),
    build: (a, v) => {
      const { cx, cy, Z0, Z1, W } = a, pr = W * 0.15, ra = W * 0.35, zc = Z0 + a.H * 0.62, bd = W * 0.14;
      a.outline('EQUIP-HIDDEN');
      a.cyl(cx, cy, zc - bd * 0.35, zc + bd * 0.35, bd, 6); a.ell(cx, cy, zc + bd * 0.4, bd * 0.7, bd * 0.7, bd * 0.35, 12, 6); a.box(cx - bd * 0.7, cy - bd * 0.5, zc - bd * 0.8, cx + bd * 0.7, cy + bd * 0.5, zc - bd * 0.35);
      a.circ(cx, cy, bd, 'EQUIP');
      for (let i = 0; i < 6; i++) {
        const g = (i / 6) * m.PI * 2 + m.PI / 6, x = cx + m.cos(g) * ra, y = cy + m.sin(g) * ra;
        a.tube([[cx + m.cos(g) * bd * 0.6, cy + m.sin(g) * bd * 0.6, zc], [x, y, zc + 8]], [W * 0.012, W * 0.01], 6);
        a.cyl(x, y, zc - W * 0.01, zc + W * 0.05, W * 0.025, 10); a.cyl(x, y, zc + W * 0.05, zc + W * 0.062, pr, 24);
        a.circ(x, y, pr, 'EQUIP'); a.circ(x, y, W * 0.025, 'EQUIP-DETAIL'); a.line(cx + m.cos(g) * bd, cy + m.sin(g) * bd, x, y, 'EQUIP-DETAIL');
      }
      for (const s of [-1, 1]) { const x = cx + s * bd * 1.1; a.tube([[x, cy - ra * 0.8, Z0 + 10], [x, cy + ra * 0.8, Z0 + 10]], [W * 0.008, W * 0.008], 6); for (const y of [cy - ra * 0.5, cy + ra * 0.5]) a.tube([[x, y, Z0 + 10], [cx + s * bd * 0.7, y, zc - bd * 0.7]], [W * 0.007, W * 0.007], 6); a.line(x, cy - ra * 0.8, x, cy + ra * 0.8, 'EQUIP-DETAIL'); }
      a.box(cx - bd * 0.25, cy - bd * 0.3, zc - bd * 1.05, cx + bd * 0.25, cy + bd * 0.3, zc - bd * 0.8); a.ell(cx, cy, zc - bd * 1.2, bd * 0.35, bd * 0.35, bd * 0.3, 10, 6);
      a.log('Added the hexagonal body with battery, six arms with motors and propeller discs, the belly gimbal and camera ball and the landing skids (plan and 3D).');
    } }),

  fam({ cat: 'aviation/aircraft', title: 'Generic fixed-wing survey drone',
    desc: (v) => `Fixed-wing unmanned survey aircraft with a ${v.span} ft span: a slim fuselage with a nose camera bulb, a straight wing with winglets, a V tail, a rear pusher propeller and a belly skid.`,
    vs: [['hand-launched, 6 ft span', 6], ['catapult-launched, 9 ft span', 9], ['runway, 14 ft span', 14]].map(([l, span]) => [l, span * 12, m.round(span * 12 * 0.62), m.round(span * 12 * 0.2), 0, { span }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W } = a, L = a.D, R = W * 0.04, zc = Z0 + a.H * 0.32;
      a.outline('EQUIP-HIDDEN');
      a.tube([[cx, YF + L * 0.03, zc], [cx, YF + L * 0.12, zc], [cx, YF + L * 0.6, zc], [cx, YB - L * 0.14, zc + R * 0.2], [cx, YB - L * 0.1, zc + R * 0.3]], [R * 0.4, R, R, R * 0.5, R * 0.3], 14);
      a.ellp(cx, (YF + YB) / 2, R, L * 0.48);
      a.ell(cx, YF + L * 0.12, zc - R * 0.85, R * 0.5, R * 0.8, R * 0.4, 8, 5);
      const yw = YF + L * 0.3, cw = L * 0.16;
      for (const s of [-1, 1]) {
        const pts = [[cx + s * R * 0.7, yw], [cx + s * (W / 2 - 40), yw + cw * 0.5], [cx + s * (W / 2 - 40), yw + cw * 0.95], [cx + s * R * 0.7, yw + cw * 1.1]];
        a.prism(s > 0 ? pts : pts.slice().reverse(), zc + R * 0.4, zc + R * 0.4 + W * 0.012); a.poly(pts);
        a.box(cx + s * (W / 2 - 40) - 4, yw + cw * 0.5, zc + R * 0.4, cx + s * (W / 2 - 40) + 4, yw + cw * 0.95, zc + R * 0.4 + a.H * 0.35);
      }
      for (const s of [-1, 1]) { a.tube([[cx, YB - L * 0.12, zc + R * 0.3], [cx + s * W * 0.14, YB - L * 0.04, zc + a.H * 0.6]], [R * 0.14, R * 0.12], 6); const pts = [[cx + s * 20, YB - L * 0.17], [cx + s * W * 0.15, YB - L * 0.065], [cx + s * W * 0.15, YB - L * 0.015], [cx + s * 20, YB - L * 0.05]]; a.poly(pts, 'EQUIP-DETAIL'); }
      a.cone(cx, YB - L * 0.065, zc + R * 0.3, zc + R * 0.3 + 0.01, 1, 1, 3); a.ycyl(YB - L * 0.1, YB - L * 0.04, cx, zc + R * 0.3, R * 0.5, 10);
      a.box(cx - 5, YB - L * 0.032, zc + R * 0.3 - W * 0.12, cx + 5, YB - L * 0.028, zc + R * 0.3 + W * 0.12); a.line(cx - W * 0.12, YB - L * 0.03, cx + W * 0.12, YB - L * 0.03, 'EQUIP-DETAIL');
      a.box(cx - R * 0.25, YF + L * 0.35, Z0 + 4, cx + R * 0.25, YF + L * 0.65, zc - R * 0.8);
      a.log('Added the fuselage with camera bulb, straight wing with winglets, V tail, rear pusher propeller and the belly skid (plan and 3D).');
    } }),

  // ===================================================== ground support =====================================================
  fam({ cat: 'aviation/groundsupport', title: 'Generic aircraft catering high-loader truck',
    desc: (v) => `Catering high-loader truck with a ${v.lift} m raised cargo box: a cab chassis, a deck, two scissor lift stages, a glazed box with a side door and a rear bridge to the aircraft door, a rail around the roof and four stabilizer jacks.`,
    vs: [['regional aircraft, 3 m lift', 3, 300], ['narrow-body, 4.5 m lift', 4.5, 330], ['wide-body, 6 m lift', 6, 360]].map(([l, lift, d]) => [l, 100, d, m.round((lift * 1000 + 2400) / 25.4), 0, { lift }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      cabTruck(a, { cabL: 1900, cabH: 2800, ground: 700, wr: 520, axles: [1100, D - 1500, D - 2700], nose: 900 });
      const gz = Z0 + 700, zb = Z1 - 2400, y0 = YF + 2400, y1 = YB - 300;
      a.box(X0 + 120, YF + 2100, gz + 260, X1 - 120, YB - 100, gz + 700);
      const n = m.max(2, m.ceil((zb - gz - 700) / 1500)), dz = (zb - gz - 700 - 120) / n;
      for (const s of [-1, 1]) {
        const x = cx + s * W * 0.3;
        for (let i = 0; i < n; i++) { const za = gz + 700 + dz * i, zz = za + dz; a.tube([[x, y0 + 300, za], [x, y1 - 300, zz]], [40, 40], 6); a.tube([[x, y1 - 300, za], [x, y0 + 300, zz]], [40, 40], 6); }
        a.line(x, y0 + 300, x, y1 - 300, 'EQUIP-DETAIL');
      }
      a.box(X0 + 90, y0, zb - 120, X1 - 90, y1, zb);
      a.box(X0 + 80, y0, zb, X1 - 80, y1, Z1);
      for (const sx of [-1, 1]) { const x = cx + sx * (W / 2 - 80); a.box(x - (sx > 0 ? 0 : 10), y0 + 300, zb + 900, x + (sx > 0 ? 10 : 0), y0 + 1200, zb + 1900); a.box(x - (sx > 0 ? 0 : 10), y0 + 1500, zb + 400, x + (sx > 0 ? 10 : 0), y1 - 700, zb + 1900); }
      a.frame(X0 + 120, zb + 200, X1 - 120, Z1 - 200, y0 - 8, y0 + 12, 50); a.box(X0 + 250, y1, zb + 100, X1 - 250, y1 + 0.1, zb + 100.1);
      a.rect(X0 + 80, y0, X1 - 80, y1, 'EQUIP-DETAIL'); a.line(X0 + 80, y0 + 1400, X1 - 80, y0 + 1400, 'EQUIP-DETAIL');
      for (const [x, y] of [[X0 + 20, YF + 2400], [X1 - 20, YF + 2400], [X0 + 20, YB - 500], [X1 - 20, YB - 500]]) { a.cyl(x, y, Z0 + 150, gz + 260, 36, 8); a.box(x - 150, y - 150, Z0, x + 150, y + 150, Z0 + 150); a.circ(x, y, 150, 'EQUIP-DETAIL'); }
      a.log('Added the cab chassis, deck, scissor lift stages, the glazed cargo box with side door and roof, the front window frame and the four stabilizer jacks (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic aircraft refueller tanker truck',
    desc: (v) => `Aircraft refueller truck with a ${v.gal} gallon tank: a cab chassis, a horizontal elliptical-section tank with domed ends and a roof walkway with rails, a rear pump and meter cabinet, a ladder, an underwing hose reel on each side and a bonding cable reel.`,
    vs: [['2,000 gal, 2 axle', 2000, 264], ['4,000 gal, 2 axle', 4000, 312], ['6,000 gal, 3 axle', 6000, 360], ['10,000 gal, 3 axle', 10000, 432]].map(([l, gal, d]) => [l, 96, d, 128, 0, { gal, ax3: gal > 5000 }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      cabTruck(a, { cabL: 1900, cabH: 2800, ground: 750, wr: 520, axles: v.ax3 ? [1100, D - 2500, D - 1300] : [1100, D - 1300], nose: 900 });
      const R = (W / 2) * 0.8, zc = Z0 + 1900, ty0 = YF + 2250, ty1 = YB - 1050;
      a.ycyl(ty0, ty1, cx, zc, R, 24); a.ell(cx, ty0, zc, R, 150, R, 16, 8); a.ell(cx, ty1, zc, R, 150, R, 16, 8);
      a.box(cx - R * 0.35, ty0 + 400, zc + R - 20, cx + R * 0.35, ty1 - 200, zc + R + 40);
      for (const s of [-1, 1]) { a.tube([[cx + s * R * 0.35, ty0 + 400, zc + R + 40], [cx + s * R * 0.35, ty1 - 200, zc + R + 40]], [14, 14], 6); for (let k = 0; k < 4; k++) { const y = ty0 + 400 + ((ty1 - ty0 - 600) * k) / 3; a.tube([[cx + s * R * 0.35, y, zc + R + 40], [cx + s * R * 0.35, y, zc + R + 380]], [12, 12], 6); } a.tube([[cx + s * R * 0.35, ty0 + 400, zc + R + 380], [cx + s * R * 0.35, ty1 - 200, zc + R + 380]], [12, 12], 6); }
      for (let k = 1; k < 5; k++) { const y = ty0 + ((ty1 - ty0) * k) / 5; a.line(cx - R, y, cx + R, y, 'EQUIP-DETAIL'); }
      a.cyl(cx, ty0 + (ty1 - ty0) * 0.5, zc + R, zc + R + 140, 160, 12); a.circ(cx, ty0 + (ty1 - ty0) * 0.5, 160, 'EQUIP-DETAIL');
      a.box(X0 + 100, ty1 - 100, Z0 + 750 + 260, X1 - 100, YB - 40, zc - 300); a.box(X0 + 140, YB - 40, Z0 + 1100, X1 - 140, YB - 20, zc - 450); a.rect(X0 + 100, ty1, X1 - 100, YB - 40, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) { const x = cx + s * (R * 0.5); a.cyl(x, YB - 20, zc - 420, zc - 340, 40, 8); }
      for (const s of [-1, 1]) reel(a, s > 0 ? X1 - 400 : X0 + 190, s > 0 ? X1 - 190 : X0 + 400, ty0 + (ty1 - ty0) * 0.45, Z0 + 750 + 400, 190);
      ladder(a, cx + W * 0.28, YB - 20, Z0 + 1000, YB - 420, zc + R + 40, 420, 6);
      a.tube([[cx - 300, YB - 30, zc + 200], [cx - 300, YB + 0, zc + 200]], [10, 10], 5);
      a.log('Added the cab chassis, elliptical tank with domed ends, roof walkway with rails and dome, rear pump and meter cabinet, ladder and two underwing hose reels (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic apron passenger bus',
    desc: (v) => `Apron passenger bus, ${v.len} ft long with ${v.doors} wide doors on each side: a low-floor body with a window band, a glazed front windscreen, a roof air-conditioning box, mirrors, headlamps and ${v.ax} axles on wheels.`,
    vs: [['2 axle, 36 ft', 36, 2, 2, 1], ['3 axle, 45 ft', 45, 3, 3, 1], ['3 axle high-capacity, 55 ft', 55, 3, 3, 2]].map(([l, len, ax, doors, wide]) => [l, 108, len * 12, 120, 0, { len, ax, doors, wide }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      const zf = Z0 + 420, zr = Z1 - 360;
      a.box(X0 + 30, YF + 40, zf, X1 - 30, YB - 30, zr);
      a.box(X0 + 70, YF + 70, zr, X1 - 70, YB - 70, Z1 - 330 + 0.1 + 0);
      a.box(cx - W * 0.2, YF + D * 0.3, zr, cx + W * 0.2, YB - D * 0.18, Z1);
      const dw = 1300, sp = (D - 1500 - v.doors * dw) / (v.doors + 1);
      for (const s of [-1, 1]) {
        const xs = cx + s * (W / 2 - 30);
        for (let i = 0; i <= v.doors; i++) { const y0 = YF + 900 + i * (sp + dw), y1 = y0 + sp; if (y1 > y0 + 200) a.box(s > 0 ? xs : xs - 10, y0 + 40, Z0 + 1150, s > 0 ? xs + 10 : xs, y1 - 40, Z0 + 2150); }
        for (let i = 0; i < v.doors; i++) { const y0 = YF + 900 + sp + i * (sp + dw); a.box(s > 0 ? xs : xs - 12, y0, Z0 + 520, s > 0 ? xs + 12 : xs, y0 + dw, Z0 + 2200); a.rect(s > 0 ? xs - 20 : xs - 6, y0, s > 0 ? xs + 6 : xs + 20, y0 + dw, 'EQUIP-DETAIL'); a.line(cx + s * (W / 2 - 20), y0 + dw / 2, cx + s * (W / 2 - 20), y0 + dw / 2 + 1, 'EQUIP-DETAIL'); }
      }
      a.frame(X0 + 160, Z0 + 1050, X1 - 160, Z0 + 2300, YF + 28, YF + 48, 55); a.box(X0 + 160, YF + 20, Z0 + 1050, X1 - 160, YF + 28, Z0 + 2300);
      for (const sx of [-1, 1]) { a.box(cx + sx * (W / 2 - 300) - 90, YF + 10, zf + 140, cx + sx * (W / 2 - 300) + 90, YF + 40, zf + 260); a.box(cx + sx * (W / 2 + 30) - 15, YF + 220, Z0 + 1350, cx + sx * (W / 2 + 30) + 15, YF + 320, Z0 + 1900); }
      a.box(X0 + 20, YF, Z0 + 420, X1 - 20, YF + 40, Z0 + 560); a.box(X0 + 20, YB - 40, Z0 + 420, X1 - 20, YB, Z0 + 560);
      const ys = v.ax === 2 ? [YF + 1700, YB - 1800] : [YF + 1700, YB - 3000, YB - 1600];
      wheelPairs(a, ys, 420, 300, 25);
      a.line(X0 + 30, YF + 900, X1 - 30, YF + 900, 'EQUIP-DETAIL'); a.rect(cx - W * 0.2, YF + D * 0.3, cx + W * 0.2, YB - D * 0.18, 'EQUIP-DETAIL');
      a.log('Added the low-floor body with window band and wide doors, the glazed windscreen, roof air-conditioning box, mirrors, headlamps and bumpers and ' + v.ax + ' axles of wheels (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic aircraft air start unit',
    desc: (v) => `${v.k} air start unit on a ${v.n}-wheel chassis: a louvered engine and compressor housing with a service door, an exhaust stack, a large-bore air hose coiled on a reel with a connector, a control panel and a drawbar with a tow eye.`,
    vs: [['light, 2 wheel', 'Light', 2, 60, 110, 64], ['medium, 4 wheel', 'Medium', 4, 66, 130, 72], ['heavy high-flow, 4 wheel', 'Heavy high-flow', 4, 72, 156, 80]].map(([l, k, n, w, d, h]) => [l, w, d, h, 0, { k, n }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      const wr = 260, by = YF + 800;
      a.box(X0 + 60, by, Z0 + wr + 40, X1 - 60, YB - 30, Z1 - 380);
      a.box(X0 + 70, by + 100, Z1 - 380, X1 - 70, YB - 110, Z1 - 140);
      for (let z = Z0 + wr + 200; z < Z1 - 500; z += 90) { a.box(X0 + 55, by + 200, z, X0 + 62, by + 700, z + 18); a.box(X1 - 62, by + 200, z, X1 - 55, by + 700, z + 18); }
      a.box(X1 - 64, by + 900, Z0 + wr + 150, X1 - 56, YB - 250, Z1 - 560); a.rect(X1 - 70, by + 900, X1 - 50, YB - 250, 'EQUIP-DETAIL');
      a.cyl(X0 + 220, YB - 260, Z1 - 140, Z1, 70, 12); a.cyl(X0 + 220, YB - 260, Z1 - 20, Z1, 90, 12); a.circ(X0 + 220, YB - 260, 70, 'EQUIP-DETAIL');
      reel(a, X0 + 70, X0 + 300, by + 330, Z1 - 600, 330); reel(a, X0 + 70, X0 + 300, by + 330, Z1 - 600, 200);
      a.tube([[X0 + 190, by + 330 - 330, Z1 - 600], [X0 + 190, YF + 220, Z0 + wr + 220]], [34, 34], 8); a.box(X0 + 130, YF + 150, Z0 + wr + 150, X0 + 250, YF + 280, Z0 + wr + 290);
      a.box(cx + 100, by - 14, Z1 - 900, X1 - 150, by + 4, Z1 - 560); for (let i = 0; i < 3; i++) a.cyl(cx + 190 + i * 150, by - 18, Z1 - 740, Z1 - 710, 40, 8);
      const ws = v.n === 4 ? [by + 150, YB - 200] : [(by + YB) / 2];
      for (const y of ws) { whl(a, X0 + 30, y, wr, 130, Z0 + wr); whl(a, X1 - 30, y, wr, 130, Z0 + wr); }
      a.tube([[cx, by + 60, Z0 + wr + 60], [cx, YF + 80, Z0 + wr + 160]], [18, 18], 8); a.tube([[cx - 200, YF + 90, Z0 + wr + 160], [cx + 200, YF + 90, Z0 + wr + 160]], [14, 14], 6); a.cyl(cx, YF + 70, Z0 + wr + 100, Z0 + wr + 200, 40, 10);
      a.log('Added the louvered housing with service door, exhaust stack, hose reel with large-bore air hose and connector, control panel, wheels and the drawbar with tow eye (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic aircraft gas servicing cart',
    desc: (v) => `Aircraft gas servicing cart carrying ${v.n} upright ${v.n > 1 ? 'cylinders' : 'cylinder'} with shoulders, valves and caps, restrained by a chain, with a gauge and regulator panel, a hose coil, a push handle, two large rear wheels and a front castor.`,
    vs: [['single cylinder', 1, 22, 26], ['twin cylinder', 2, 26, 30], ['four cylinder bank', 4, 36, 32]].map(([l, n, w, d]) => [l, w, d, 62, 0, { n }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      const r = 115, cz = Z0 + 230, pos = v.n === 1 ? [[cx, YF + D * 0.45]] : v.n === 2 ? [[cx - 145, YF + D * 0.45], [cx + 145, YF + D * 0.45]] : [[cx - 145, YF + D * 0.3], [cx + 145, YF + D * 0.3], [cx - 145, YF + D * 0.62], [cx + 145, YF + D * 0.62]];
      a.box(X0 + 20, YF + 80, Z0 + 150, X1 - 20, YB - 40, cz);
      const ch = Z1 - 180 - cz;
      for (const [x, y] of pos) { a.cyl(x, y, cz, cz + ch * 0.82, r, 14); a.cone(x, y, cz + ch * 0.82, cz + ch * 0.95, r, 40, 14); a.cyl(x, y, cz + ch * 0.95, cz + ch * 1.02, 36, 8); a.box(x - 25, y - 25, cz + ch * 1.02, x + 25, y + 25, cz + ch * 1.02 + 50); a.circ(x, y, r, 'EQUIP'); a.circ(x, y, 40, 'EQUIP-DETAIL'); }
      a.tube([[X0 + 25, YF + 100, Z0 + 150], [X0 + 25, YF + 100, Z1 - 80], [X1 - 25, YF + 100, Z1 - 80], [X1 - 25, YF + 100, Z0 + 150]], [10, 10, 10, 10], 6);
      a.tube([[X0 + 25, YB - 50, Z0 + 150], [X0 + 25, YB - 50, Z0 + 700]], [10, 10], 6); a.tube([[X1 - 25, YB - 50, Z0 + 150], [X1 - 25, YB - 50, Z0 + 700]], [10, 10], 6);
      a.tube([[X0 + 25, YB - 50, Z0 + 700], [X0 + 25, YB + 0, Z0 + 700], [X1 - 25, YB + 0, Z0 + 700], [X1 - 25, YB - 50, Z0 + 700]].slice(0, 4), [10, 10, 10, 10], 6);
      a.box(X0 + 30, YF + 20, Z0 + 750, X0 + 330, YF + 100, Z0 + 1050); a.cyl(X0 + 110, YF + 20, Z0 + 850, Z0 + 880, 40, 10); a.cyl(X0 + 230, YF + 20, Z0 + 850, Z0 + 880, 40, 10);
      whl(a, X0 + 20, YB - 120, 150, 60, Z0 + 150); whl(a, X1 - 20, YB - 120, 150, 60, Z0 + 150); whl(a, cx, YF + 140, 70, 40, Z0 + 70);
      a.line(X0 + 20, YF + 80, X1 - 20, YF + 80, 'EQUIP-DETAIL');
      a.log('Added the base frame, the upright cylinders with shoulders, valves and caps, the restraint rail, the gauge and regulator panel, push handle, rear wheels and front castor (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic mobile aircraft access platform',
    desc: (v) => `Mobile aircraft access platform with a ${v.ph} ft high working deck: a four-wheel base frame with stabilizer feet, four posts${v.ph > 8 ? ' with diagonal bracing' : ''}, a deck with toe board and three guard rails, a ${v.n}-tread stair on the front and a gate.`,
    vs: [['4 ft deck', 4, 44, 66], ['8 ft deck', 8, 48, 84], ['12 ft deck', 12, 60, 108], ['16 ft deck', 16, 72, 132]].map(([l, ph, w, d]) => [l, w, d, ph * 12 + 42, 0, { ph, n: m.ceil(ph * 12 / 7.5) }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      const pz = Z0 + v.ph * 304.8, dy0 = YF + D * 0.42, wr = 90;
      a.box(X0 + 40, dy0, Z0 + 150, X1 - 40, YB - 40, Z0 + 200); a.box(X0 + 40, dy0, Z0 + 150, X0 + 90, YB - 40, Z0 + 250); a.box(X1 - 90, dy0, Z0 + 150, X1 - 40, YB - 40, Z0 + 250);
      for (const [x, y] of [[X0 + 65, dy0 + 40], [X1 - 65, dy0 + 40], [X0 + 65, YB - 80], [X1 - 65, YB - 80]]) { a.tube([[x, y, Z0 + 200], [x, y, pz - 70]], [34, 34], 8); a.cyl(x, y, Z0 + 20, Z0 + 150, 25, 8); a.cyl(x, y, Z0, Z0 + 20, 70, 10); }
      if (v.ph > 8) { const x = X0 + 65, z0 = Z0 + 250, z1 = pz - 100; a.tube([[x, dy0 + 40, z0], [x, YB - 80, z1]], [10, 10], 5); a.tube([[x, YB - 80, z0], [x, dy0 + 40, z1]], [10, 10], 5); const x2 = X1 - 65; a.tube([[x2, dy0 + 40, z0], [x2, YB - 80, z1]], [10, 10], 5); a.tube([[x2, YB - 80, z0], [x2, dy0 + 40, z1]], [10, 10], 5); }
      a.box(X0 + 20, dy0 - 20, pz - 70, X1 - 20, YB - 20, pz); a.rect(X0 + 20, dy0 - 20, X1 - 20, YB - 20, 'EQUIP');
      a.box(X0 + 20, dy0 - 20, pz, X1 - 20, dy0 - 10, pz + 150); a.box(X0 + 20, YB - 30, pz, X1 - 20, YB - 20, pz + 150);
      for (const [x0, y0, x1, y1] of [[X0 + 20, dy0 - 20, X0 + 20, YB - 20], [X1 - 20, dy0 - 20, X1 - 20, YB - 20], [X0 + 20, YB - 20, X1 - 20, YB - 20]]) { a.tube([[x0, y0, pz + 500], [x1, y1, pz + 500]], [12, 12], 5); a.tube([[x0, y0, pz + 1000], [x1, y1, pz + 1000]], [12, 12], 5); for (let k = 0; k <= 4; k++) { const f = k / 4; a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, pz], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, pz + 1000]], [10, 10], 5); } }
      a.tube([[X0 + 20, dy0 - 20, pz + 1000], [X0 + 20, dy0 - 20, pz]], [12, 12], 5); a.tube([[X1 - 20, dy0 - 20, pz + 1000], [X1 - 20, dy0 - 20, pz]], [12, 12], 5);
      stairs(a, cx, YF + 60, Z0 + 120, dy0 - 20, pz, W - 330, v.n);
      for (const s of [-1, 1]) a.tube([[cx + s * (W / 2 - 150), YF + 60, Z0 + 1050], [cx + s * (W / 2 - 150), dy0 - 20, pz + 1000]], [12, 12], 5);
      a.line(X0 + 20, dy0, X1 - 20, dy0, 'EQUIP-DETAIL');
      a.log('Added the base frame with stabilizer feet, the four posts' + (v.ph > 8 ? ' with bracing' : '') + ', the deck with toe board and guard rails, the front stair with handrails and the gate (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic aircraft tail support stand',
    desc: (v) => `${v.k} aircraft tail support stand with a tubular base on four casters, a telescoping mast with a screw jack wheel and a safety collar, a padded saddle cradle at the top and a diagonal brace set.`,
    vs: [['regional, 5 ft', 'Regional', 40, 40, 62], ['narrow-body, 7 ft', 'Narrow-body', 52, 52, 86], ['wide-body, 9 ft', 'Wide-body', 66, 66, 112]].map(([l, k, w, d, h]) => [l, w, d, h, 0, { k }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const bz = Z0 + 140;
      for (const s of [-1, 1]) { a.tube([[cx + s * (W / 2 - 80), YF + 80, bz], [cx + s * (W / 2 - 80), YB - 80, bz]], [28, 28], 8); a.tube([[X0 + 80, cy + s * (D / 2 - 80), bz], [X1 - 80, cy + s * (D / 2 - 80), bz]], [28, 28], 8); }
      a.tube([[X0 + 80, YF + 80, bz], [X1 - 80, YB - 80, bz]], [20, 20], 6); a.tube([[X0 + 80, YB - 80, bz], [X1 - 80, YF + 80, bz]], [20, 20], 6);
      for (const [x, y] of [[X0 + 80, YF + 80], [X1 - 80, YF + 80], [X0 + 80, YB - 80], [X1 - 80, YB - 80]]) { a.cyl(x, y, Z0 + 130, bz, 14, 6); whl(a, x, y, 70, 40, Z0 + 70); }
      const top = Z1 - 200;
      a.cyl(cx, cy, bz, Z0 + (top - Z0) * 0.58, 62, 14); a.cyl(cx, cy, Z0 + (top - Z0) * 0.5, top, 44, 14);
      a.cyl(cx, cy, Z0 + (top - Z0) * 0.58, Z0 + (top - Z0) * 0.58 + 30, 85, 14);
      a.xcyl(cx - 160, cx + 160, cy, Z0 + (top - Z0) * 0.3, 18, 8); a.cyl(cx + 160, cy, Z0 + (top - Z0) * 0.3 - 80, Z0 + (top - Z0) * 0.3 + 80, 80, 10); a.rect(cx + 80, cy - 80, cx + 240, cy + 80, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) { a.tube([[cx + s * (W / 2 - 80), cy, bz], [cx, cy, Z0 + (top - Z0) * 0.5]], [14, 14], 6); }
      a.box(cx - 360, cy - 140, top, cx + 360, cy + 140, top + 60); a.box(cx - 360, cy - 140, top + 60, cx - 280, cy + 140, Z1); a.box(cx + 280, cy - 140, top + 60, cx + 360, cy + 140, Z1);
      a.rect(cx - 360, cy - 140, cx + 360, cy + 140, 'EQUIP-DETAIL'); a.circ(cx, cy, 62, 'EQUIP-DETAIL');
      a.log('Added the tubular base with four casters, the telescoping mast with screw jack wheel and collar, the diagonal braces and the padded saddle cradle (plan and 3D).');
    } }),

  fam({ cat: 'aviation/groundsupport', title: 'Generic airside baggage cage cart',
    desc: (v) => `Airside hand-pushed baggage cart: a steel floor, ${v.k}, a push handle and four castors${v.tier > 1 ? ' with ' + v.tier + ' shelf levels' : ''}.`,
    vs: [['open frame, 2 shelf levels', 'a tubular open frame', 2, 36, 60, 60], ['wire cage, 3 shelf levels', 'a wire-mesh cage with a drop gate', 3, 36, 60, 72], ['enclosed bin with lid', 'a closed panel bin with a hinged lid and a latch', 1, 36, 60, 56]].map(([l, k, tier, w, d, h]) => [l, w, d, h, 0, { k, tier, bin: l.startsWith('enclosed'), cage: l.startsWith('wire') }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      const fz = Z0 + 200;
      a.box(X0 + 20, YF + 20, fz - 40, X1 - 20, YB - 20, fz);
      for (const [x, y] of [[X0 + 70, YF + 80], [X1 - 70, YF + 80], [X0 + 70, YB - 80], [X1 - 70, YB - 80]]) { a.cyl(x, y, Z0 + 110, fz - 40, 12, 6); whl(a, x, y, 80, 40, Z0 + 80); }
      if (v.bin) { a.box(X0 + 30, YF + 30, fz, X1 - 30, YB - 30, Z1 - 120); a.box(X0 + 15, YF + 20, Z1 - 120, X1 - 15, YB - 20, Z1 - 80); for (let z = fz + 140; z < Z1 - 200; z += 220) a.line(X0 + 30, YF + 30, X1 - 30, YF + 30, 'EQUIP-DETAIL'); a.box(cx - 80, YF + 14, Z1 - 200, cx + 80, YF + 24, Z1 - 150); }
      else {
        for (const [x, y] of [[X0 + 30, YF + 30], [X1 - 30, YF + 30], [X0 + 30, YB - 30], [X1 - 30, YB - 30]]) a.tube([[x, y, fz], [x, y, Z1 - 150]], [11, 11], 6);
        for (let k = 0; k < v.tier; k++) { const z = fz + ((Z1 - 150 - fz) * (k + 1)) / (v.tier + 0.001) - (k === v.tier - 1 ? 0 : 0); a.tube([[X0 + 30, YF + 30, z], [X1 - 30, YF + 30, z], [X1 - 30, YB - 30, z], [X0 + 30, YB - 30, z], [X0 + 30, YF + 30, z]], [10, 10, 10, 10, 10], 5); if (k < v.tier - 1) a.box(X0 + 34, YF + 34, z - 14, X1 - 34, YB - 34, z); }
        if (v.cage) for (let i = 1; i < 6; i++) { const x = X0 + 30 + ((W - 60) * i) / 6; a.tube([[x, YB - 30, fz], [x, YB - 30, Z1 - 150]], [4, 4], 4); const y = YF + 30 + ((D - 60) * i) / 6; a.tube([[X0 + 30, y, fz], [X0 + 30, y, Z1 - 150]], [4, 4], 4); a.tube([[X1 - 30, y, fz], [X1 - 30, y, Z1 - 150]], [4, 4], 4); }
      }
      a.tube([[X0 + 30, YB - 30, fz], [X0 + 30, YB + 0 - 12, Z1 - 20], [X1 - 30, YB - 12, Z1 - 20], [X1 - 30, YB - 30, fz]], [10, 10, 10, 10], 6);
      a.line(X0 + 30, YF + 30, X1 - 30, YF + 30, 'EQUIP-DETAIL'); a.line(X0 + 30, YB - 30, X1 - 30, YB - 30, 'EQUIP-DETAIL');
      a.log('Added the steel floor, ' + (v.bin ? 'the closed bin with hinged lid and latch' : 'the framed shelves' + (v.cage ? ' and wire-mesh sides' : '')) + ', the push handle and four castors (plan and 3D).');
    } }),

  // ===================================================== airfield =====================================================
  fam({ cat: 'aviation/airfield', title: 'Generic apron high-mast floodlight tower',
    desc: (v) => `Apron high-mast floodlight tower, ${v.ft} ft tall: a round base plate with a door cabinet, a tapered ${v.sides}-sided style pole, a service ladder rail, a ring head frame carrying ${v.lamps} lamp heads and a red obstruction lamp on top.`,
    vs: [['65 ft, 8 lamps', 65, 8, 60, 14], ['100 ft, 12 lamps', 100, 12, 84, 14], ['130 ft, 16 lamps', 130, 16, 100, 16]].map(([l, ft, lamps, dia, sides]) => [l, dia, dia, ft * 12 + 18, 0, { ft, lamps, sides }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
      const rr = W / 2 - 60, scale = v.ft / 65, ph = Z1 - Z0 - 560;
      a.cyl(cx, cy, Z0, Z0 + 150, 330 * m.min(1.2, scale), 20); a.circ(cx, cy, 330 * m.min(1.2, scale), 'EQUIP-DETAIL');
      a.box(cx + 120, cy - 220, Z0 + 150, cx + 120 + 320, cy + 220, Z0 + 1300); a.rect(cx + 120, cy - 220, cx + 440, cy + 220, 'EQUIP-DETAIL');
      a.tube([[cx, cy, Z0 + 150], [cx, cy, Z0 + 150 + ph * 0.5], [cx, cy, Z0 + 150 + ph]], [230 * m.min(1.2, scale), 170 * m.min(1.2, scale), 120], v.sides);
      a.tube([[cx - 110, cy - 60, Z0 + 400], [cx - 110, cy - 60, Z0 + 150 + ph - 200]], [10, 10], 5); a.tube([[cx - 150, cy - 60, Z0 + 400], [cx - 150, cy - 60, Z0 + 150 + ph - 200]], [10, 10], 5);
      const hz = Z0 + 150 + ph;
      const ring = []; for (let i = 0; i <= 16; i++) { const g = (i / 16) * m.PI * 2; ring.push([cx + m.cos(g) * rr, cy + m.sin(g) * rr, hz + 120]); }
      a.tube(ring, ring.map(() => 22), 6);
      for (let i = 0; i < 6; i++) { const g = (i / 6) * m.PI * 2; a.tube([[cx, cy, hz], [cx + m.cos(g) * rr, cy + m.sin(g) * rr, hz + 120]], [16, 16], 5); }
      a.cyl(cx, cy, hz, hz + 400, 80, 10);
      for (let i = 0; i < v.lamps; i++) { const g = (i / v.lamps) * m.PI * 2, x = cx + m.cos(g) * rr, y = cy + m.sin(g) * rr; a.box(x - 85, y - 85, hz - 20, x + 85, y + 85, hz + 340); a.rect(x - 85, y - 85, x + 85, y + 85, 'EQUIP-DETAIL'); }
      a.circ(cx, cy, rr, 'EQUIP-DETAIL');
      beacon(a, cx, cy, hz + 400, 70);
      a.log('Added the base plate and door cabinet, tapered polygonal pole with ladder rails, ring head frame with ' + v.lamps + ' lamp heads and the red obstruction lamp (plan and 3D).');
    } }),

  fam({ cat: 'aviation/airfield', title: 'Generic airfield perimeter sliding gate',
    desc: (v) => `Airfield perimeter cantilever sliding gate, ${v.ft} ft clear opening: two end posts, a framed mesh leaf with a top and bottom rail, a bracing diagonal, a barbed-arm extension, carriage wheels on a ground track and a keypad post.`,
    vs: [['12 ft opening', 12], ['20 ft opening', 20], ['30 ft opening', 30]].map(([l, ft]) => [l, ft * 12 + 120, 18, 96, 0, { ft }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
      const t = 11, ox0 = X0 + 220, ox1 = ox0 + v.ft * 304.8;
      for (const x of [ox0 - 110, ox1 + 110]) { a.box(x - 100, cy - 100, Z0, x + 100, cy + 100, Z1 - 330); a.rect(x - 100, cy - 100, x + 100, cy + 100); }
      const lx0 = ox0 + 120, lx1 = X1 - 20, gz = Z0 + 120, gt = Z1 - 420;
      a.tube([[lx0, cy, gz], [lx1, cy, gz]], [30, 30], 6); a.tube([[lx0, cy, gt], [lx1, cy, gt]], [30, 30], 6); a.tube([[lx0, cy, (gz + gt) / 2], [lx1, cy, (gz + gt) / 2]], [20, 20], 6);
      a.tube([[lx0, cy, gz], [lx1, cy, gt]], [14, 14], 5);
      const n = m.floor((lx1 - lx0) / 120);
      for (let i = 0; i <= n; i++) { const x = lx0 + ((lx1 - lx0) * i) / n; a.tube([[x, cy, gz], [x, cy, gt]], [i % 6 === 0 ? 20 : 6, i % 6 === 0 ? 20 : 6], 5); }
      a.line(lx0, cy, lx1, cy, 'EQUIP'); a.rect(lx0, cy - 30, lx1, cy + 30, 'EQUIP');
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const z = gt + 40 + k * 90; a.tube([[lx0, cy + s * 20, z], [lx0 + (lx1 - lx0) * 0.12, cy + s * 120, z + 50]], [6, 6], 4); }
      for (const x of [lx0 + 220, lx1 - 500]) { a.box(x - 120, cy - 40, Z0 + 20, x + 120, cy + 40, gz); whl(a, x - 60, cy, 70, 60, Z0 + 70); whl(a, x + 60, cy, 70, 60, Z0 + 70); }
      a.box(X0, cy - 15, Z0, X1, cy + 15, Z0 + 20);
      a.cyl(ox1 + 380, cy + 0, Z0, Z0 + 1100, 40, 10); a.box(ox1 + 330, cy - 40, Z0 + 1100, ox1 + 430, cy + 40, Z0 + 1350); a.circ(ox1 + 380, cy, 40, 'EQUIP-DETAIL');
      a.log('Added the two end posts, the framed mesh leaf with rails, diagonal and barbed arm, the carriage wheels on a ground track and the keypad post (plan and 3D).');
    } }),

  fam({ cat: 'aviation/airfield', title: 'Generic glide slope antenna mast with equipment shelter',
    desc: (v) => `Glide slope antenna mast, ${v.ft} ft tall: a four-leg lattice mast with cross bracing, ${v.n} dipole antenna elements with reflector panels at set heights, a safety rail platform and a small equipment shelter at its foot.`,
    vs: [['2 antennas, 30 ft', 30, 2, 72], ['3 antennas, 45 ft', 45, 3, 90], ['5 antennas, 60 ft', 60, 5, 120]].map(([l, ft, n, w]) => [l, w, 72, ft * 12 + 24, 0, { ft, n }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
      const mh = Z1 - Z0 - 600, mw = 340, mx = cx - W * 0.18, my = YB - 500;
      a.box(mx - 400, my - 400, Z0, mx + 400, my + 400, Z0 + 150);
      const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      for (const [sx, sy] of legs) a.tube([[mx + sx * mw / 2, my + sy * mw / 2, Z0 + 150], [mx + sx * mw * 0.3, my + sy * mw * 0.3, Z0 + 150 + mh]], [24, 20], 6);
      const k = m.max(4, m.round(mh / 700));
      for (let i = 0; i < k; i++) { const f0 = i / k, f1 = (i + 1) / k, w0 = mw * (1 - 0.4 * f0) / 2, w1 = mw * (1 - 0.4 * f1) / 2, z0 = Z0 + 150 + mh * f0, z1 = Z0 + 150 + mh * f1; a.tube([[mx - w0, my - w0, z0], [mx + w1, my - w1, z1]], [8, 8], 4); a.tube([[mx + w0, my - w0, z0], [mx - w1, my - w1, z1]], [8, 8], 4); a.tube([[mx - w0, my + w0, z0], [mx + w1, my + w1, z1]], [8, 8], 4); a.tube([[mx + w0, my - w0, z0], [mx + w1, my - w1, z1]].slice(0, 0).concat([[mx - w0, my - w0, z1], [mx + w1, my - w1, z1]]), [8, 8], 4); }
      for (let i = 0; i < v.n; i++) {
        const f = v.n === 1 ? 0.7 : 0.35 + (0.6 * i) / (v.n - 1), z = Z0 + 150 + mh * f, ar = W * 0.4 * (1 - 0.1 * i);
        a.xcyl(mx - ar, mx + ar, my - mw * 0.5 - 60, z, 14, 6); a.box(mx - ar * 0.9, my - mw * 0.5 - 100, z - 150, mx + ar * 0.9, my - mw * 0.5 - 90, z + 150); a.box(mx - 20, my - mw * 0.5 - 90, z - 15, mx + 20, my - mw * 0.5 - 20, z + 15);
        a.line(mx - ar, my - mw * 0.5 - 60, mx + ar, my - mw * 0.5 - 60, 'EQUIP-DETAIL');
      }
      const pz = Z0 + 150 + mh * 0.5; a.box(mx - 300, my - 300, pz, mx + 300, my + 300, pz + 25);
      a.tube([[mx - 300, my - 300, pz + 900], [mx + 300, my - 300, pz + 900], [mx + 300, my + 300, pz + 900], [mx - 300, my + 300, pz + 900], [mx - 300, my - 300, pz + 900]], [8, 8, 8, 8, 8], 4);
      a.box(cx + W * 0.1, cy - 280, Z0, cx + W * 0.1 + 1100, cy + 100, Z0 + 1500); a.box(cx + W * 0.1 - 40, cy - 300, Z0 + 1500, cx + W * 0.1 + 1140, cy + 120, Z0 + 1560); a.rect(cx + W * 0.1, cy - 280, cx + W * 0.1 + 1100, cy + 100, 'EQUIP-DETAIL');
      a.log('Added the foundation pad, four-leg lattice mast with bracing, the dipole antenna elements with reflector panels, the rail platform and the equipment shelter (plan and 3D).');
    } }),

  fam({ cat: 'aviation/airfield', title: 'Generic visual docking guidance unit',
    desc: (v) => `Aircraft stand visual docking guidance unit on ${v.k}: a base plate, a post, a housing with a sun visor, a lens window with a dot-matrix display panel and a row of centreline light heads.`,
    vs: [['a low post, 8 ft', 'a low post', 8, 'post'], ['a tall post, 13 ft', 'a tall post', 13, 'post'], ['a gantry arm, 16 ft', 'a gantry arm over the stand', 16, 'arm']].map(([l, k, ft, mode]) => [l, mode === 'arm' ? 120 : 48, 30, ft * 12 + 8, 0, { k, ft, mode }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
      const px = v.mode === 'arm' ? X1 - 80 : cx;
      a.box(px - 200, cy - 200, Z0, px + 200, cy + 200, Z0 + 40); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.cyl(px + sx * 150, cy + sy * 150, Z0 + 40, Z0 + 70, 14, 6);
      const ph = Z1 - Z0 - (v.mode === 'arm' ? 450 : 750);
      a.cyl(px, cy, Z0 + 40, Z0 + 40 + ph, 60, 12);
      const hx = v.mode === 'arm' ? cx - W * 0.1 : cx, hz = Z0 + 40 + ph;
      if (v.mode === 'arm') a.tube([[px, cy, hz - 100], [px, cy, hz], [hx + 250, cy, hz]], [48, 48, 36], 8);
      const hw = 520, hh = 360;
      a.box(hx - hw / 2, cy - 140, hz, hx + hw / 2, cy + 140, hz + hh);
      a.box(hx - hw / 2 - 20, cy - 190, hz + hh, hx + hw / 2 + 20, cy + 140, hz + hh + 40);
      a.box(hx - hw / 2 + 40, cy - 150, hz + 40, hx + hw / 2 - 40, cy - 138, hz + hh - 60);
      for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) a.box(hx - hw / 2 + 60 + i * 33, cy - 156, hz + 70 + j * 55, hx - hw / 2 + 60 + i * 33 + 18, cy - 148, hz + 70 + j * 55 + 18);
      for (let i = 0; i < 5; i++) a.cyl(hx - 160 + i * 80, cy - 150, hz - 60, hz - 10, 20, 8);
      a.rect(hx - hw / 2, cy - 140, hx + hw / 2, cy + 140, 'EQUIP-DETAIL'); a.circ(px, cy, 60, 'EQUIP-DETAIL');
      a.log('Added the base plate and post' + (v.mode === 'arm' ? ' with a gantry arm' : '') + ', the housing with sun visor, the lens window with dot-matrix display and the light heads (plan and 3D).');
    } }),

  fam({ cat: 'aviation/airfield', title: 'Generic drive-through de-icing gantry',
    desc: (v) => `Drive-through aircraft de-icing gantry for ${v.k} aircraft, ${v.span} ft between legs: four tubular legs, a truss beam with spray boom heads over the lane, a walkway with rails, an operator cab and a stair to the deck.`,
    vs: [['narrow-body, 100 ft span', 'narrow-body', 100, 360], ['wide-body, 190 ft span', 'wide-body', 190, 420]].map(([l, k, span, h]) => [l, span * 12 + 120, 288, h, 0, { k, span }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const lx = [X0 + 300, X1 - 300], ly = [YF + 500, YB - 500], bz = Z1 - 900;
      for (const x of lx) for (const y of ly) { a.box(x - 250, y - 250, Z0, x + 250, y + 250, Z0 + 120); a.tube([[x, y, Z0 + 120], [x, y, bz]], [110, 90], 8); a.rect(x - 250, y - 250, x + 250, y + 250, 'EQUIP-DETAIL'); }
      for (const x of lx) { a.tube([[x, ly[0], Z0 + 600], [x, ly[1], bz - 600]], [40, 40], 6); a.tube([[x, ly[1], Z0 + 600], [x, ly[0], bz - 600]], [40, 40], 6); a.tube([[x, ly[0], bz], [x, ly[1], bz]], [90, 90], 8); }
      for (const y of ly) {
        a.tube([[lx[0], y, bz], [lx[1], y, bz]], [70, 70], 8); a.tube([[lx[0], y, bz + 900], [lx[1], y, bz + 900]], [60, 60], 8);
        const k = m.round((lx[1] - lx[0]) / 1600);
        for (let i = 0; i < k; i++) { const x0 = lx[0] + ((lx[1] - lx[0]) * i) / k, x1 = lx[0] + ((lx[1] - lx[0]) * (i + 1)) / k; a.tube([[x0, y, i % 2 ? bz + 900 : bz], [x1, y, i % 2 ? bz : bz + 900]], [30, 30], 5); }
      }
      a.box(lx[0], cy - 400, bz + 900, lx[1], cy + 400, bz + 960); a.rect(lx[0], cy - 400, lx[1], cy + 400, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) a.tube([[lx[0], cy + s * 400, bz + 960], [lx[1], cy + s * 400, bz + 960]], [10, 10], 4);
      const nz = m.round((lx[1] - lx[0]) / 2200);
      for (let i = 0; i <= nz; i++) { const x = lx[0] + ((lx[1] - lx[0]) * i) / nz; a.tube([[x, cy, bz + 900], [x, cy, bz - 300]], [28, 28], 6); a.ell(x, cy, bz - 360, 80, 80, 60, 8, 5); a.circ(x, cy, 70, 'EQUIP-DETAIL'); }
      a.box(lx[0] + 400, cy - 500, bz + 960, lx[0] + 2000, cy + 500, bz + 2200); a.frame(lx[0] + 400, bz + 1200, lx[0] + 2000, bz + 2100, cy - 510, cy - 490, 40);
      ladder(a, lx[0], ly[1] + 280, Z0 + 100, ly[1] + 280, bz + 900, 450, 14);
      a.log('Added the four legs with bracing and footings, the truss beam with spray boom heads, the walkway with rails and the operator cab (plan and 3D).');
    } }),

  fam({ cat: 'aviation/airfield', title: 'Generic runway visual range sensor stand',
    desc: (v) => `Runway visual range sensor stand: ${v.k} on a frangible base, with a sensor head and shield, a cable box, a small equipment cabinet and a ground rod.`,
    vs: [['forward scatter sensor, 14 ft mast', 'a forward scatter sensor head on a mast', 14, false], ['transmissometer pair, 20 ft baseline', 'a transmitter and receiver pair on short stands facing each other', 14, true]].map(([l, k, ft, pair]) => [l, pair ? 20 * 12 + 40 : 56, 36, ft * 12 / (pair ? 4 : 1) + (pair ? 20 : 12), 0, { k, pair }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
      const stand = (x, head) => {
        a.cyl(x, cy, Z0, Z0 + 60, 120, 12); a.cyl(x, cy, Z0 + 60, Z1 - 250, v.pair ? 45 : 40, 10); a.cyl(x, cy, Z0 + 60, Z0 + 140, 70, 10);
        a.box(x - 90, cy - 90, Z1 - 250, x + 90, cy + 90, Z1 - 80); a.box(x - 130, cy - 90, Z1 - 80, x + 130, cy + 90, Z1 - 40); a.circ(x, cy, 40, 'EQUIP-DETAIL');
        if (head) { a.xcyl(x - 120, x + 120, cy, Z1 - 165, 55, 10); a.circ(x, cy, 55, 'EQUIP-DETAIL'); }
      };
      if (v.pair) { stand(X0 + 150, 1); stand(X1 - 150, 1); a.line(X0 + 150, cy, X1 - 150, cy, 'EQUIP-HIDDEN'); a.box(cx - 120, cy - 100, Z0, cx + 120, cy + 100, Z0 + 600); a.rect(cx - 120, cy - 100, cx + 120, cy + 100, 'EQUIP-DETAIL'); }
      else {
        stand(cx - 80, 0);
        for (const s of [-1, 1]) { const x = cx - 80 + s * 300, zz = Z1 - 150; a.tube([[cx - 80 + s * 90, cy, zz], [x, cy, zz + 0]], [28, 28], 8); a.box(x - 50, cy - 90, zz - 90, x + 50, cy + 90, zz + 90); a.line(cx - 80, cy, x, cy, 'EQUIP-DETAIL'); }
        a.box(cx + 120, cy - 100, Z0, cx + 420, cy + 100, Z0 + 700); a.rect(cx + 120, cy - 100, cx + 420, cy + 100, 'EQUIP-DETAIL');
      }
      a.tube([[X0 + 40, cy + 120, Z0 + 4], [X0 + 40, cy + 120, Z0 - 0 + 4 + 1]], [5, 5], 4);
      a.log('Added the frangible base and ' + v.k + ', the sensor shield, cable box and equipment cabinet (plan and 3D).');
    } }),

  // ===================================================== hangar =====================================================
  fam({ cat: 'aviation/hangar', title: 'Generic turbofan engine on transport cradle',
    desc: (v) => `Turbofan engine, ${v.fd} in fan diameter, on a two-saddle transport cradle: a nacelle with an inlet lip and spinner, a fan case, a tapering core with an exhaust cone, mounting pylon stubs, a skid base with fork pockets and four casters.`,
    vs: [['regional, 50 in fan', 50], ['narrow-body, 80 in fan', 80], ['wide-body, 120 in fan', 120]].map(([l, fd]) => [l, fd + 40, m.round(fd * 2.3), fd + 54, 0, { fd }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const R = v.fd * 12.7, bz = Z0 + 300, zc = bz + R + 160, L = D - 200, y0 = YF + 100;
      a.box(X0 + 40, YF + 40, Z0 + 150, X1 - 40, YB - 40, bz); a.box(X0 + 40, YF + 40, Z0 + 150, X0 + 160, YB - 40, bz + 40); a.box(X1 - 160, YF + 40, Z0 + 150, X1 - 40, YB - 40, bz + 40);
      for (const [x, y] of [[X0 + 100, YF + 110], [X1 - 100, YF + 110], [X0 + 100, YB - 110], [X1 - 100, YB - 110]]) { a.cyl(x, y, Z0 + 110, Z0 + 150, 18, 6); whl(a, x, y, 80, 50, Z0 + 80); }
      const prof = [[0, 0.88], [0.04, 1.0], [0.12, 1.02], [0.34, 0.98], [0.5, 0.8], [0.72, 0.62], [0.9, 0.5], [1, 0.34]];
      a.tube(prof.map(([f]) => [cx, y0 + f * L, zc]), prof.map(([, r]) => R * r), 24);
      a.ell(cx, y0 + 40, zc, R * 0.26, L * 0.04, R * 0.26, 12, 6);
      a.cone(cx, y0 + 60, zc, zc + 0.01, 1, 1, 3);
      a.tube([[cx, y0 + L * 0.5, zc], [cx, y0 + L * 0.93, zc], [cx, YB - 100, zc]], [R * 0.4, R * 0.3, 20], 14);
      a.tube([[cx, y0 + L * 0.02, zc], [cx, y0 + L * 0.1, zc]], [R * 0.2, R * 0.18], 10);
      for (let i = 0; i < 14; i++) { const g = (i / 14) * m.PI * 2; a.tube([[cx, y0 + L * 0.07, zc], [cx + m.cos(g) * R * 0.78, y0 + L * 0.07, zc + m.sin(g) * R * 0.78]], [6, 6], 3); }
      for (const f of [0.25, 0.7]) { const y = y0 + L * f; a.box(cx - R * 0.6, y - 70, bz, cx + R * 0.6, y + 70, bz + 120); a.box(cx - R * 0.65, y - 60, bz + 100, cx - R * 0.55, y + 60, zc - R * 0.3); a.box(cx + R * 0.55, y - 60, bz + 100, cx + R * 0.65, y + 60, zc - R * 0.3); a.box(cx - R * 0.78, y - 60, zc - R * 0.6, cx + R * 0.78, y + 60, zc - R * 0.5); }
      a.box(cx - 70, y0 + L * 0.3, zc + R * 0.95, cx + 70, y0 + L * 0.6, zc + R * 1.08);
      a.ellp(cx, y0 + L * 0.5, R * 0.9, L * 0.5, 'EQUIP-DETAIL'); a.line(cx, y0, cx, y0 + L, 'EQUIP-DETAIL'); a.circ(cx, y0 + 40, R * 0.26, 'EQUIP-DETAIL');
      a.log('Added the skid base with casters, the two saddle stands, the nacelle with inlet lip, spinner and fan blades, the tapering core with exhaust cone and the pylon stub (plan and 3D).');
    } }),

  fam({ cat: 'aviation/hangar', title: 'Generic aircraft wing cradle trolley',
    desc: (v) => `Wing transport trolley carrying a ${v.k} half wing, ${v.ft} ft long: a tapered swept wing panel resting on ${v.n} padded cradle stands with braced uprights, a drawbar and swivel casters, and a tip support.`,
    vs: [['regional, 30 ft half wing', 'regional', 30, 3, 120], ['narrow-body, 55 ft half wing', 'narrow-body', 55, 4, 168], ['wide-body, 80 ft half wing', 'wide-body', 80, 5, 216]].map(([l, k, ft, n, d]) => [l, ft * 12 + 36, d, 66 + ft / 3, 0, { k, ft, n }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const sz = Z0 + 300 + 0, wt = a.H * 0.22 * 25.4 / 25.4 * 0.5;
      const ws = Z1 - wt - 20, root = D - 700, tipc = root * 0.3, x0 = X0 + 60, x1 = X1 - 60, yb = YB - 150;
      const pts = [[x0, yb], [x1, yb - (root - tipc) * 0.5 - root * 0.35], [x1, yb - (root - tipc) * 0.5 - root * 0.35 - tipc], [x0, yb - root]];
      a.prism(pts.slice().reverse(), ws, ws + wt); a.poly(pts);
      for (const f of [0.12, 0.35, 0.58, 0.8]) { const x = x0 + (x1 - x0) * f; a.line(x, yb - root * (1 - 0.5 * f) + 0, x, yb, 'EQUIP-DETAIL'); }
      const xs = []; for (let i = 0; i < v.n; i++) xs.push(x0 + 300 + ((x1 - x0 - 700) * i) / (v.n - 1));
      a.box(X0 + 20, cy - 450, Z0 + 150, X1 - 20, cy - 350, Z0 + 250); a.box(X0 + 20, cy + 350, Z0 + 150, X1 - 20, cy + 450, Z0 + 250);
      for (const x of xs) {
        const frac = (x - x0) / (x1 - x0), cy0 = yb - root * (1 - 0.5 * frac) * 0.55;
        a.box(x - 60, cy - 450, Z0 + 250, x + 60, cy + 450, Z0 + 300); a.box(x - 50, cy - 440, Z0 + 300, x + 50, cy - 340, ws - 30); a.box(x - 50, cy + 340, Z0 + 300, x + 50, cy + 440, ws - 30);
        a.box(x - 90, cy - 460, ws - 40, x + 90, cy + 460, ws); a.tube([[x, cy - 440, Z0 + 300], [x, cy - 100, ws - 30]], [14, 14], 5); a.tube([[x, cy + 440, Z0 + 300], [x, cy + 100, ws - 30]], [14, 14], 5);
        for (const s of [-1, 1]) { a.cyl(x, cy + s * 400, Z0 + 110, Z0 + 150, 18, 6); whl(a, x, cy + s * 400, 90, 50, Z0 + 90); }
        a.rect(x - 90, cy - 460, x + 90, cy + 460, 'EQUIP-DETAIL');
      }
      a.tube([[xs[0], cy, Z0 + 270], [X0 + 20, YF + 60, Z0 + 270]].slice(0, 0).concat([[xs[0], cy - 440, Z0 + 270], [X0 + 20, YF + 60, Z0 + 330]]), [14, 14], 6);
      a.log('Added the tapered swept wing panel with rib lines, ' + v.n + ' padded cradle stands with braced uprights, the base rails with swivel casters and the drawbar (plan and 3D).');
    } }),

  fam({ cat: 'aviation/hangar', title: 'Generic aircraft tire storage rack',
    desc: (v) => `Aircraft tire storage rack with ${v.bays} bays and ${v.lv} levels: a welded steel frame with uprights, cross rails and tire cradle arms, ${v.bays * v.lv * 2} large tires stored on edge, rail guards and base feet.`,
    vs: [['2 bays, 2 levels', 2, 2], ['3 bays, 2 levels', 3, 2], ['4 bays, 3 levels', 4, 3]].map(([l, bays, lv]) => [l, bays * 48 + 4, 40, lv * 36 + 12, 0, { bays, lv }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const bw = (W - 100) / v.bays, lh = (Z1 - Z0 - 250) / v.lv;
      for (let i = 0; i <= v.bays; i++) for (const y of [YF + 50, YB - 50]) { a.box(X0 + 50 + i * bw - 30, y - 30, Z0, X0 + 50 + i * bw + 30, y + 30, Z1 - 100); }
      for (let i = 0; i <= v.bays; i++) a.box(X0 + 50 + i * bw - 20, YF + 50, Z0 + 20, X0 + 50 + i * bw + 20, YB - 50, Z0 + 80);
      for (let k = 0; k <= v.lv; k++) { const z = Z0 + 170 + k * lh; if (k === v.lv) { a.box(X0 + 20, YF + 20, Z1 - 140, X1 - 20, YF + 80, Z1 - 100); a.box(X0 + 20, YB - 80, Z1 - 140, X1 - 20, YB - 20, Z1 - 100); continue; } a.box(X0 + 20, YF + 20, z, X1 - 20, YF + 70, z + 40); a.box(X0 + 20, YB - 70, z, X1 - 20, YB - 20, z + 40); }
      for (let i = 0; i < v.bays; i++) for (let k = 0; k < v.lv; k++) for (let t = 0; t < 2; t++) {
        const x = X0 + 50 + i * bw + bw * (0.3 + 0.4 * t), z = Z0 + 210 + k * lh + 330;
        a.xcyl(x - 110, x + 110, cy, z, 330, 18); a.xcyl(x - 112, x + 112, cy, z, 160, 12); a.rect(x - 110, cy - 330, x + 110, cy + 330, 'EQUIP-DETAIL');
      }
      for (let i = 0; i <= v.bays; i++) { const x = X0 + 50 + i * bw; a.line(x, YF + 50, x, YB - 50, 'EQUIP'); }
      a.log('Added the welded uprights with base feet, the level rails and cradle arms, and the ' + (v.bays * v.lv * 2) + ' large tires stored on edge (plan and 3D).');
    } }),

  fam({ cat: 'aviation/hangar', title: 'Generic aircraft hydraulic axle jack',
    desc: (v) => `${v.t} ton hydraulic axle jack: a low wheeled base with a fork front, a vertical ram with a padded saddle head, a hydraulic pump body with a pump handle and release valve, and a pushing handle.`,
    vs: [['10 ton', 10, 24, 36, 40], ['25 ton', 25, 28, 40, 52], ['50 ton', 50, 36, 48, 64]].map(([l, t, w, d, h]) => [l, w, d, h, 0, { t }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const bz = Z0 + 120 + v.t * 3;
      for (const s of [-1, 1]) { a.box(cx + s * (W / 2 - 80) - 40, YF + 40, Z0 + 60, cx + s * (W / 2 - 80) + 40, YB - 140, bz); }
      a.box(X0 + 40, YB - 300, Z0 + 60, X1 - 40, YB - 120, bz + 60); a.box(X0 + 40, YF + 40, Z0 + 60, X1 - 40, YF + 120, bz);
      for (const [x, y] of [[X0 + 70, YF + 80], [X1 - 70, YF + 80]]) whl(a, x, y, 60, 40, Z0 + 60); for (const [x, y] of [[X0 + 70, YB - 80], [X1 - 70, YB - 80]]) whl(a, x, y, 70, 40, Z0 + 70);
      const ry = cy + 80;
      a.cyl(cx, ry, bz + 60, Z0 + (Z1 - Z0) * 0.55, 70 + v.t * 1.2, 14); a.cyl(cx, ry, Z0 + (Z1 - Z0) * 0.55, Z1 - 100, 50 + v.t * 0.9, 14); a.cyl(cx, ry, Z1 - 100, Z1 - 50, 85, 12); a.box(cx - 120, ry - 90, Z1 - 50, cx + 120, ry + 90, Z1); a.circ(cx, ry, 70 + v.t * 1.2, 'EQUIP-DETAIL');
      a.box(cx - 100, YB - 280, bz + 60, cx + 100, YB - 130, bz + 260); a.cyl(cx + 130, YB - 200, bz + 60, bz + 220, 30, 8);
      a.tube([[cx - 60, YB - 120, bz + 160], [cx - 60, YB + 0, bz + 360]].slice(0, 2), [14, 14], 6);
      a.tube([[cx - 60, YB - 10, bz + 360], [cx + 60, YB - 10, bz + 360]], [12, 12], 6);
      a.tube([[cx, YB - 280, bz + 260], [cx, YB - 360, bz + 560]], [10, 10], 5);
      a.line(X0 + 40, YB - 300, X1 - 40, YB - 300, 'EQUIP-DETAIL'); a.circ(cx, ry, 50, 'EQUIP-DETAIL');
      a.log('Added the wheeled base with fork front, the two-stage ram with padded saddle, the pump body with release valve and the pump and push handles (plan and 3D).');
    } }),

  fam({ cat: 'aviation/hangar', title: 'Generic hangar lift-up canopy door',
    desc: (v) => `Hangar lift-up canopy door, ${v.ft} ft wide and ${v.h} ft high, drawn raised outward at about 35 degrees: two side columns, a header beam, a ribbed door leaf on top hinges and two hydraulic rams from the columns to the leaf.`,
    vs: [['60 ft wide, 18 ft high', 60, 18], ['90 ft wide, 22 ft high', 90, 22], ['120 ft wide, 26 ft high', 120, 26]].map(([l, ft, h]) => [l, ft * 12 + 48, m.round(h * 12 * 0.82 + 40), m.round(h * 12 * 1.54 + 36), 0, { ft, h }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const hh = v.h * 304.8, cw = 400, hy = YB - 150;
      for (const x of [X0 + cw / 2, X1 - cw / 2]) { a.box(x - cw / 2, hy - 300, Z0, x + cw / 2, hy + 100, hh + 400); a.rect(x - cw / 2, hy - 300, x + cw / 2, hy + 100, 'EQUIP-DETAIL'); }
      a.box(X0, hy - 300, hh, X1, hy + 100, hh + 400); a.rect(X0, hy - 300, X1, hy + 100, 'EQUIP');
      const ang = 35 * m.PI / 180, Ll = hh, ty = hy - 300 - Ll * m.cos(ang), tz = hh + 200 + Ll * m.sin(ang) * 0.9, hz = hh + 150, t = 90;
      a.box(X0 + cw, hy - 330, hh + 150, X1 - cw, hy - 300, hh + 330);
      prismX(a, [[hy - 300, hz - t / 2], [ty, tz - t / 2], [ty, tz + t / 2], [hy - 300, hz + t / 2 + 0.01]], X0 + cw, X1 - cw);
      for (let i = 0; i <= m.round((W - 2 * cw) / 1500); i++) { const x = X0 + cw + ((W - 2 * cw) * i) / m.round((W - 2 * cw) / 1500); prismX(a, [[hy - 300, hz - t], [ty, tz - t], [ty, tz - t / 2], [hy - 300, hz - t / 2]], x - 40, x + 40); a.line(x, ty, x, hy - 300, 'EQUIP-DETAIL'); }
      a.rect(X0 + cw, ty, X1 - cw, hy - 300, 'EQUIP');
      for (const x of [X0 + cw + 600, X1 - cw - 600]) { const mx = (ty + hy - 300) / 2, mz = (tz + hz) / 2; a.tube([[x, hy - 150, hh * 0.3], [x, mx, mz - t]], [40, 32], 8); a.ycyl(hy - 150 - 1, hy - 150, x, hh * 0.3, 60, 8); a.line(x, hy - 150, x, mx, 'EQUIP-HIDDEN'); }
      a.box(X0, YB - 30, Z0, X1, YB, 40); a.line(X0, hy + 100, X1, hy + 100, 'EQUIP-DETAIL');
      a.log('Added the two side columns, header beam, the ribbed leaf raised on its top hinges and the two hydraulic rams (plan and 3D).');
    } }),

  fam({ cat: 'aviation/hangar', title: 'Generic hangar fall-protection gantry',
    desc: (v) => `Hangar fall-protection gantry spanning ${v.span} ft over an aircraft wing position: four posts on wheeled bases with diagonal bracing, two long runway beams, two cross beams, a catwalk with rails and a traveling trolley with a lifeline and harness hook.`,
    vs: [['24 ft span, 12 ft high', 24, 12, 11], ['36 ft span, 16 ft high', 36, 16, 13], ['48 ft span, 20 ft high', 48, 20, 15]].map(([l, span, h, d]) => [l, span * 12 + 24, d * 12, h * 12 + 36, 0, { span, h }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const px = [X0 + 160, X1 - 160], py = [YF + 160, YB - 160], tz = Z1 - 1100, bz = Z0 + 250;
      for (const x of px) for (const y of py) { a.tube([[x, y, bz], [x, y, tz]], [60, 60], 8); a.box(x - 180, y - 180, Z0 + 120, x + 180, y + 180, bz); whl(a, x - 100, y, 100, 60, Z0 + 100); whl(a, x + 100, y, 100, 60, Z0 + 100); a.rect(x - 180, y - 180, x + 180, y + 180, 'EQUIP-DETAIL'); }
      for (const y of py) { a.tube([[px[0], y, tz], [px[1], y, tz]], [70, 70], 8); a.tube([[px[0], y, tz - 800], [px[1], y, tz - 800]], [30, 30], 6); const n = m.round((px[1] - px[0]) / 1400); for (let i = 0; i < n; i++) a.tube([[px[0] + ((px[1] - px[0]) * i) / n, y, i % 2 ? tz : tz - 800], [px[0] + ((px[1] - px[0]) * (i + 1)) / n, y, i % 2 ? tz - 800 : tz]], [16, 16], 5); }
      for (const x of px) { a.tube([[x, py[0], tz], [x, py[1], tz]], [70, 70], 8); a.tube([[x, py[0], bz + 400], [x, py[1], tz - 500]], [20, 20], 5); a.tube([[x, py[1], bz + 400], [x, py[0], tz - 500]], [20, 20], 5); }
      a.box(px[0], py[0], tz + 70, px[1], py[1], tz + 110);
      for (const [x0, y0, x1, y1] of [[px[0], py[0], px[1], py[0]], [px[0], py[1], px[1], py[1]]]) { a.tube([[x0, y0, tz + 1100], [x1, y1, tz + 1100]], [14, 14], 5); a.tube([[x0, y0, tz + 600], [x1, y1, tz + 600]], [14, 14], 5); const n = m.round((px[1] - px[0]) / 1800); for (let i = 0; i <= n; i++) { const f = i / n; a.tube([[x0 + (x1 - x0) * f, y0, tz + 110], [x0 + (x1 - x0) * f, y0, tz + 1100]], [12, 12], 5); } }
      const tx = cx + (px[1] - px[0]) * 0.18;
      a.box(tx - 200, cy - 120, tz + 110, tx + 200, cy + 120, tz + 310); a.tube([[tx, cy, tz + 110], [tx, cy, tz - 1500]].map((p) => p), [10, 10], 5); a.ell(tx, cy, tz - 1620, 40, 40, 100, 8, 5); a.circ(tx, cy, 60, 'EQUIP-DETAIL');
      a.line(px[0], cy, px[1], cy, 'EQUIP-DETAIL'); a.rect(px[0], py[0], px[1], py[1], 'EQUIP');
      a.log('Added the four wheeled posts with bracing, the runway and cross beams, the catwalk deck with rails and the traveling trolley with lifeline and harness hook (plan and 3D).');
    } }),

  // ===================================================== rescue =====================================================
  fam({ cat: 'aviation/rescue', title: 'Generic airport high-reach extendable turret vehicle',
    desc: (v) => `Airport rescue vehicle with a ${v.bm} m high-reach extendable boom: a three-axle cab chassis with a light bar, a water tank body, a rear turntable, a three-stage telescoping boom raised at about 40 degrees carrying a piercing-tip nozzle and a camera head, and four stabilizer jacks.`,
    vs: [['12 m boom', 12], ['15 m boom', 15], ['18 m boom', 18]].map(([l, bm]) => [l, 118, m.round((bm * 1000 * 0.766 + 3600) / 25.4), m.round((3000 + bm * 1000 * 0.643 + 700) / 25.4), 0, { bm }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      cabTruck(a, { cabL: 2100, cabH: 3000, ground: 750, wr: 560, axles: [1200, D - 2700, D - 1300], nose: 1000 });
      const gz = Z0 + 750, ty = YF + 2450;
      a.box(X0 + 100, ty, gz + 260, X1 - 100, YB - 100, Z0 + 2400); a.rect(X0 + 100, ty, X1 - 100, YB - 100, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) a.box(cx + s * (W / 2 - 90) - 4, ty + 300, Z0 + 900, cx + s * (W / 2 - 90) + 4, YB - 500, Z0 + 2100);
      a.box(cx - 420, YF + 20, Z0 + 3000 + 20, cx + 420, YF + 120, Z0 + 3000 + 120);
      a.box(cx - 450, YB - 2000, Z0 + 2400, cx + 450, YB - 700, Z0 + 2700); a.cyl(cx, YB - 1350, Z0 + 2400, Z0 + 2850, 360, 16); a.circ(cx, YB - 1350, 360, 'EQUIP-DETAIL');
      const ang = 40 * m.PI / 180, bm = v.bm * 1000, px = YB - 1350, pz = Z0 + 2850, st = [0.36, 0.34, 0.3];
      let y = px, z = pz, rr = [150, 120, 95];
      for (let i = 0; i < 3; i++) { const l = bm * st[i], y1 = y - l * m.cos(ang), z1 = z + l * m.sin(ang); a.tube([[cx, y, z], [cx, y1, z1]], [rr[i], rr[i]], 10); y = y1; z = z1; }
      a.tube([[cx, px, pz - 20], [cx, px - 600, pz - 450]], [30, 30], 6);
      a.cyl(cx, px - 600, Z0 + 2400, pz - 430, 26, 6);
      const ny = y - 250, nz = z + 160;
      a.tube([[cx, y, z], [cx, ny - 300, nz + 80]], [90, 60], 10); a.tube([[cx, ny - 300, nz + 80], [cx, ny - 520, nz + 140]], [60, 0.01 + 8], 10); a.ell(cx + 0, ny - 100, nz + 60, 110, 90, 90, 10, 6);
      a.line(cx, px, cx, y, 'EQUIP'); a.rect(cx - 120, y, cx + 120, px, 'EQUIP-DETAIL');
      for (const [x, yy] of [[X0 + 20, ty + 200], [X1 - 20, ty + 200], [X0 + 20, YB - 350], [X1 - 20, YB - 350]]) { a.cyl(x, yy, Z0 + 150, gz + 260, 40, 8); a.box(x - 170, yy - 170, Z0, x + 170, yy + 170, Z0 + 150); a.circ(x, yy, 170, 'EQUIP-DETAIL'); }
      a.log('Added the cab chassis with light bar, the tank body, rear turntable, the three-stage telescoping boom with piercing-tip nozzle and camera head, and the four stabilizer jacks (plan and 3D).');
    } }),

  fam({ cat: 'aviation/rescue', title: 'Generic airport support water tender',
    desc: (v) => `Airport support water tender carrying ${v.gal} gallons: a crew-cab chassis with a light bar, a cylindrical tank body with a roof walkway and a front-roof deck monitor, side pump panels, a rear hose bed and two suction connections.`,
    vs: [['3,000 gal, 2 axle', 3000, 288, 2], ['5,000 gal, 3 axle', 5000, 348, 3], ['8,000 gal, 3 axle', 8000, 408, 3]].map(([l, gal, d, ax]) => [l, 102, d, 126, 0, { gal, ax }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      cabTruck(a, { cabL: 2300, cabH: 3000, ground: 750, wr: 540, axles: v.ax === 3 ? [1200, D - 2500, D - 1200] : [1200, D - 1300], nose: 1000 });
      const R = W / 2 * 0.82, zc = Z0 + 1850, ty0 = YF + 2450, ty1 = YB - 700;
      a.ycyl(ty0, ty1, cx, zc, R, 22); a.ell(cx, ty0, zc, R, 120, R, 14, 8); a.ell(cx, ty1, zc, R, 120, R, 14, 8);
      for (let k = 1; k < 6; k++) a.line(cx - R, ty0 + ((ty1 - ty0) * k) / 6, cx + R, ty0 + ((ty1 - ty0) * k) / 6, 'EQUIP-DETAIL');
      a.box(cx - 380, ty0 + 200, zc + R - 30, cx + 380, ty1 - 200, zc + R + 20);
      a.box(cx - 250, YF + 20, Z0 + 3000 + 20, cx + 250, YF + 120, Z0 + 3000 + 110);
      a.cyl(cx, ty0 + 500, zc + R + 20, zc + R + 380, 55, 8); a.tube([[cx, ty0 + 500, zc + R + 380], [cx, ty0 + 100, zc + R + 480]], [45, 32], 8); a.circ(cx, ty0 + 500, 55, 'EQUIP-DETAIL');
      a.box(X0 + 90, ty0 + 800, Z0 + 750 + 260, X1 - 90, ty1 - 600, zc - 200);
      for (const s of [-1, 1]) { const x = cx + s * (W / 2 - 70); a.box(x - (s > 0 ? 0 : 10), ty0 + 900, Z0 + 1300, x + (s > 0 ? 10 : 0), ty0 + 1800, zc - 250); for (let i = 0; i < 3; i++) a.cyl(x + s * 6, ty0 + 1050 + i * 280, Z0 + 1550, Z0 + 1600, 50, 8); }
      a.box(X0 + 100, ty1 - 200, zc - 300, X1 - 100, YB - 40, zc + R * 0.75); for (let i = 0; i < 6; i++) a.xcyl(X0 + 160, X1 - 160, ty1 - 100 + i * 80, zc + R * 0.4 + 40, 28, 8);
      a.rect(X0 + 100, ty1 - 200, X1 - 100, YB - 40, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) { a.cyl(cx + s * 500, YB - 20, Z0 + 1200, Z0 + 1300, 70, 10); a.circ(cx + s * 500, YB - 20, 70, 'EQUIP-DETAIL'); }
      a.log('Added the crew-cab chassis with light bar, the cylindrical tank with roof walkway and deck monitor, the pump panels, the rear hose bed and two suction connections (plan and 3D).');
    } }),

  fam({ cat: 'aviation/rescue', title: 'Generic aircraft emergency evacuation slide',
    desc: (v) => `Inflatable aircraft emergency evacuation slide shown deployed from a ${v.sill} in door sill: a door frame and sill platform, a sloped sliding surface between two large side tubes with cross tubes, a head-end tube and a gas cylinder pack.`,
    vs: [['72 in sill, single lane', 72, 44], ['108 in sill, single lane', 108, 44], ['180 in sill, dual lane', 180, 78]].map(([l, sill, w]) => [l, w, m.round(sill * 1.1) + 24, sill + 48, 0, { sill }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
      const sz = Z0 + v.sill * 25.4, sy = YB - 400, ty = YF + 50, tr = 140;
      a.box(X0 - 0.01 + 20, sy, sz - 90, X1 - 20, YB, sz); a.frame(X0 + 20, sz, X1 - 20, Z1, sy + 100, sy + 160, 70);
      for (const s of [-1, 1]) { const x = cx + s * (W / 2 - tr - 20); a.tube([[x, sy + 100, sz - 60], [x, ty + 200, Z0 + tr * 1.2], [x, ty, Z0 + tr]], [tr, tr, tr * 0.9], 10); a.line(x, ty, x, sy, 'EQUIP-DETAIL'); }
      const n = m.round((sz - Z0) / 450);
      for (let i = 0; i <= n; i++) { const f = i / n, y = ty + 200 + (sy + 100 - ty - 200) * f, z = Z0 + tr * 1.2 + (sz - 60 - Z0 - tr * 1.2) * f; a.tube([[cx - W / 2 + tr * 2, y, z], [cx + W / 2 - tr * 2, y, z]], [tr * 0.5, tr * 0.5], 8); }
      prismX(a, [[sy + 100, sz - 150], [ty + 200, Z0 + tr * 1.2 - 80], [ty + 200, Z0 + tr * 1.2 - 40], [sy + 100, sz - 110]], cx - W / 2 + tr * 2, cx + W / 2 - tr * 2);
      a.tube([[cx - W / 2 + tr * 1.2, sy + 120, sz - 150], [cx + W / 2 - tr * 1.2, sy + 120, sz - 150]], [tr, tr], 10);
      a.cyl(cx, sy + 300, sz - 500, sz - 130, 75, 10); a.circ(cx, sy + 300, 75, 'EQUIP-DETAIL');
      a.rect(cx - W / 2 + tr * 2, ty + 200, cx + W / 2 - tr * 2, sy + 100, 'EQUIP-DETAIL'); for (let i = 1; i < n; i++) { const y = ty + 200 + ((sy + 100 - ty - 200) * i) / n; a.line(cx - W / 2 + tr * 2, y, cx + W / 2 - tr * 2, y, 'EQUIP-DETAIL'); }
      a.rect(X0 + 20, sy, X1 - 20, YB, 'EQUIP');
      a.log('Added the door frame and sill platform, the sloped sliding surface with two side tubes and cross tubes, the head-end tube and the gas cylinder pack (plan and 3D).');
    } }),

  fam({ cat: 'aviation/rescue', title: 'Generic hydraulic rescue tool cart',
    desc: (v) => `Hydraulic rescue tool cart with ${v.n} tools (${v.tools}) laid on a two-shelf steel cart with coiled hose, ${v.pu ? 'a power pack with pull cord' : 'a hand pump'}, a push handle and four wheels.`,
    vs: [['two tools, hand pump', 'spreader and cutter', 2, false], ['four tools, hand pump', 'spreader, cutter, ram, combination tool', 4, false], ['six tools with power pack', 'spreaders, cutters, rams and a combination tool', 6, true]].map(([l, tools, n, pu]) => [l, 30 + n * 2, 40 + n * 2, 40 + n * 1.5, 0, { tools, n, pu }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const z1 = Z0 + 250, z2 = Z0 + 700;
      a.box(X0 + 20, YF + 20, z1 - 30, X1 - 20, YB - 100, z1); a.box(X0 + 20, YF + 20, z2 - 30, X1 - 20, YB - 100, z2);
      for (const [x, y] of [[X0 + 30, YF + 30], [X1 - 30, YF + 30], [X0 + 30, YB - 110], [X1 - 30, YB - 110]]) a.tube([[x, y, Z0 + 150], [x, y, Z1 - 300]], [10, 10], 6);
      for (const [x, y] of [[X0 + 60, YF + 70], [X1 - 60, YF + 70]]) whl(a, x, y, 80, 40, Z0 + 80); for (const [x, y] of [[X0 + 60, YB - 150], [X1 - 60, YB - 150]]) whl(a, x, y, 100, 40, Z0 + 100);
      a.tube([[X0 + 30, YB - 110, Z1 - 300], [X0 + 30, YB - 20, Z1 - 150], [X1 - 30, YB - 20, Z1 - 150], [X1 - 30, YB - 110, Z1 - 300]], [10, 10, 10, 10], 6);
      const tw = (W - 120) / v.n;
      for (let i = 0; i < v.n; i++) { const x = X0 + 60 + tw * (i + 0.5), top = i % 2 === 0 ? z2 : z2; a.ycyl(YF + 120, YB - 260, x, top + 45, 32, 8); a.box(x - 55, YF + 100, top, x + 55, YF + 360, top + 90); a.box(x - 20, YB - 480, top, x + 20, YB - 260, top + 120); a.rect(x - 55, YF + 100, x + 55, YF + 360, 'EQUIP-DETAIL'); a.line(x, YF + 360, x, YB - 260, 'EQUIP-DETAIL'); }
      if (v.pu) { a.box(X0 + 90, YF + 140, z1, X1 - 90, YB - 300, z1 + 330); a.cyl(cx, YF + 300, z1 + 330, z1 + 370, 90, 12); a.box(X0 + 100, YF + 120, z1 + 100, X0 + 120, YF + 140, z1 + 240); for (let i = 0; i < 5; i++) a.box(X0 + 90, YF + 300 + i * 40, z1 + 60, X0 + 98, YF + 320 + i * 40, z1 + 300); }
      else { a.cyl(cx - 100, cy, z1, z1 + 240, 70, 10); a.box(cx + 20, cy - 80, z1, cx + 300, cy + 80, z1 + 150); a.tube([[cx - 100, cy, z1 + 240], [cx + 140, cy, z1 + 320]], [14, 12], 6); }
      reel(a, cx - 120, cx + 120, YB - 330, z2 + 150, 110);
      a.line(X0 + 20, YB - 100, X1 - 20, YB - 100, 'EQUIP-DETAIL');
      a.log('Added the two steel shelves with upright rail, the rescue tools with heads and handles, the coiled hose, the ' + (v.pu ? 'power pack with pull cord' : 'hand pump') + ', push handle and four wheels (plan and 3D).');
    } }),

  fam({ cat: 'aviation/rescue', title: 'Generic foam concentrate tank trailer',
    desc: (v) => `Foam concentrate tank trailer carrying ${v.gal} gallons: a horizontal tank with a dome and a roof ladder, a pump and proportioner skid at the rear, a hose reel, a drawbar with a tow eye and jockey wheel, mudguards, lamps and ${v.ax} ${v.ax > 1 ? 'axles' : 'axle'} of wheels.`,
    vs: [['500 gal, single axle', 500, 1, 144, 60, 76], ['1,500 gal, tandem', 1500, 2, 204, 82, 90]].map(([l, gal, ax, d, w, h]) => [l, w, d, h, 0, { gal, ax }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const wr = 330, R = W / 2 * 0.72, zc = Z0 + wr + 400 + R * 0.45, ty0 = YF + 1300, ty1 = YB - 700;
      a.box(X0 + 90, YF + 100, Z0 + wr + 250, X1 - 90, YB - 40, Z0 + wr + 400);
      a.ycyl(ty0, ty1, cx, zc, R, 22); a.ell(cx, ty0, zc, R, 110, R, 12, 7); a.ell(cx, ty1, zc, R, 110, R, 12, 7);
      a.cyl(cx, (ty0 + ty1) / 2, zc + R, zc + R + 120, 120, 12); a.circ(cx, (ty0 + ty1) / 2, 120, 'EQUIP-DETAIL');
      a.box(X0 + 80, ty1 - 100, Z0 + wr + 400, X1 - 80, YB - 50, zc + R * 0.4); a.rect(X0 + 80, ty1 - 100, X1 - 80, YB - 50, 'EQUIP-DETAIL');
      reel(a, X1 - 330, X1 - 110, ty0 + 400, zc + R * 0.2, 150);
      const wy = v.ax === 2 ? [(ty0 + ty1) / 2 - 330, (ty0 + ty1) / 2 + 330] : [(ty0 + ty1) / 2];
      for (const y of wy) { wheelPairs(a, [y], wr, 230, 20); }
      for (const s of [-1, 1]) for (const y of wy) { a.box(cx + s * (W / 2 - 90) - 90, y - 420, Z0 + wr * 2 + 20, cx + s * (W / 2 - 90) + 90, y + 420, Z0 + wr * 2 + 60); }
      a.tube([[cx - 120, YF + 1300, Z0 + wr + 320], [cx, YF + 60, Z0 + wr + 320]], [26, 26], 8); a.tube([[cx + 120, YF + 1300, Z0 + wr + 320], [cx, YF + 60, Z0 + wr + 320]], [26, 26], 8);
      a.cyl(cx, YF + 30, Z0 + wr + 260, Z0 + wr + 340, 55, 10); a.circ(cx, YF + 30, 55, 'EQUIP-DETAIL');
      a.tube([[cx, YF + 700, Z0 + wr + 320], [cx, YF + 700, Z0 + 150]], [22, 22], 8); whl(a, cx, YF + 700, 70, 40, Z0 + 70);
      for (const s of [-1, 1]) a.box(cx + s * (W / 2 - 70) - 40, YB - 40, Z0 + wr + 150, cx + s * (W / 2 - 70) + 40, YB, Z0 + wr + 250);
      ladder(a, cx + R * 0.5, YB - 20, Z0 + wr + 400, YB - 440, zc + R, 400, 5);
      a.log('Added the chassis and drawbar with tow eye and jockey wheel, the foam tank with dome and ladder, the pump and proportioner skid, hose reel, mudguards, lamps and wheels (plan and 3D).');
    } }),

  fam({ cat: 'aviation/rescue', title: 'Generic fire training fuselage mock-up',
    desc: (v) => `Fire training fuselage mock-up, ${v.ft} ft long and ${v.fd} in across, on a steel cradle frame: a tube section with a closed tail end, two door frames, a window row on each side, an overwing hatch, wing stubs and a stair to the forward door.`,
    vs: [['narrow-body section, 40 ft', 40, 156], ['wide-body section, 60 ft', 60, 228]].map(([l, ft, fd]) => [l, m.round(fd * 1.9 + 60), ft * 12, fd + 56, 0, { ft, fd }]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
      const R = v.fd * 12.7, zc = Z0 + 600 + R, y0 = YF + 300, y1 = YB - 100;
      for (const f of [0.12, 0.5, 0.86]) { const y = y0 + (y1 - y0) * f; a.box(cx - R * 0.8, y - 100, Z0, cx + R * 0.8, y + 100, Z0 + 500); a.box(cx - R * 0.6, y - 90, Z0 + 500, cx + R * 0.6, y + 90, zc - R * 0.7); }
      a.box(X0 + 100, y0 + 500, Z0, X0 + 160, y1 - 400, Z0 + 150);
      a.tube([[cx, y0, zc], [cx, y0 + 300, zc], [cx, y1 - 1000, zc], [cx, y1, zc]], [R * 0.75, R, R, R * 0.3], 22);
      a.ellp(cx, (y0 + y1) / 2, R, (y1 - y0) / 2); a.line(cx, y0, cx, y1, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) {
        for (let y = y0 + 1800; y < y1 - 1500; y += 620) a.box(cx + s * R * 0.96 - 7, y, zc + R * 0.2, cx + s * R * 0.96 + 7, y + 300, zc + R * 0.5);
        a.box(cx + s * R * 0.96 - 9, y0 + 900, zc - R * 0.55, cx + s * R * 0.96 + 9, y0 + 900 + 1100, zc + R * 0.5);
      }
      a.box(cx + R * 0.97 - 9, (y0 + y1) / 2, zc + R * 0.1, cx + R * 0.97 + 9, (y0 + y1) / 2 + 700, zc + R * 0.6);
      const wy = y0 + (y1 - y0) * 0.45, ww = W / 2 - 80;
      for (const s of [-1, 1]) { const pts = [[cx + s * R * 0.9, wy], [cx + s * ww, wy + 1300], [cx + s * ww, wy + 2200], [cx + s * R * 0.9, wy + 2800]]; a.prism(s > 0 ? pts : pts.slice().reverse(), zc - R * 0.5, zc - R * 0.5 + 180); a.poly(pts, 'EQUIP-DETAIL'); a.box(cx + s * (ww - 20) - 20, wy + 1400, Z0 + 800, cx + s * (ww - 20) + 20, wy + 1700, zc - R * 0.5); }
      stairs(a, cx + R * 1.2, y0 + 2200, Z0, y0 + 900, zc - R * 0.55, 900, 8);
      a.log('Added the fuselage tube with closed tail end, door frames, window rows and overwing hatch, the wing stubs, the steel cradle frame and the forward stair (plan and 3D).');
    } }),

];

export default FAMS;
