/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, earthmoving: swamp and electric excavators, pedestal breakers, trenchers, dragline buckets, towed scrapers and graders, stump grinders, water bowsers, vacuum trucks, hook-lift skips, landfill compactors, slipform and screed machines, and more attachments. Original geometry; machines by type and size class, never a maker. Sizes are transport sizes in inches. */
import { fam } from './r4-kit.mjs';

const m = Math, PI = m.PI;

// ------------------------------------------------------------------------------------------------ shared drawing helpers (mm, z up, front at -Y)
/** extrude a convex outline given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** a tyre on a lateral axle at (x, y), radius r, width w; zc = axle height (default: resting on the floor) */
function tyre(a, x, y, r, w, zc) {
  zc = zc ?? a.Z0 + r;
  a.xcyl(x - w / 2, x + w / 2, y, zc, r, 20); a.xcyl(x - w / 2 - 6, x + w / 2 + 6, y, zc, r * 0.5, 12);
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
/** a crawler track along y from y0 (front) to y1, height h, width w, centred on xc, sitting at zb */
function track(a, xc, w, y0, y1, h, zb) {
  const x0 = xc - w / 2, x1 = xc + w / 2;
  prismX(a, [[y0, zb + h * 0.35], [y0 + h * 0.3, zb], [y1 - h * 0.3, zb], [y1, zb + h * 0.3], [y1 - h * 0.22, zb + h], [y0 + h * 0.22, zb + h * 0.92]], x0, x1);
  const n = m.max(2, m.round((y1 - y0) / (h * 1.1)));
  for (let i = 1; i < n; i++) a.xcyl(x0 - 4, x1 + 4, y0 + ((y1 - y0) * i) / n, zb + h * 0.2, h * 0.13, 8);
  a.xcyl(x0 - 8, x1 + 8, y0 + h * 0.3, zb + h * 0.5, h * 0.3, 12); a.xcyl(x0 - 8, x1 + 8, y1 - h * 0.3, zb + h * 0.5, h * 0.26, 12);
  a.rect(x0, y0, x1, y1);
  for (let y = y0 + h * 0.5; y < y1 - h * 0.4; y += h * 0.45) a.line(x0, y, x1, y, 'EQUIP-DETAIL');
}
/** a scoop bucket opening forward (−Y): lip at (yl, zl), body behind it. bw width, bd depth, bh height, nt teeth */
function scoop(a, cx, yl, zl, bw, bd, bh, nt = 0, ls = 1) {
  prismX(a, [[yl, zl], [yl + bd * 0.9, zl + bh * 0.1], [yl + bd, zl + bh], [yl + bd * 0.12, zl + bh * 0.7]], cx - bw / 2, cx + bw / 2);
  a.box(cx - bw / 2, yl - 14, zl - 6, cx + bw / 2, yl + bd * 0.1, zl + bh * 0.08);
  for (let i = 0; i < nt; i++) { const x = cx - bw / 2 + (bw * (i + 0.5)) / nt; a.prism([[x - bw / (nt * 4), yl - 70 * ls], [x + bw / (nt * 4), yl - 70 * ls], [x + bw / (nt * 3), yl + 8], [x - bw / (nt * 3), yl + 8]], zl - 8, zl + bh * 0.1); }
  a.rect(cx - bw / 2, yl - 14, cx + bw / 2, yl + bd); a.line(cx - bw / 2, yl + bd * 0.3, cx + bw / 2, yl + bd * 0.3, 'EQUIP-DETAIL');
}
/** an enclosed cab: box, window frames on the front and sides, roof overhang and a wiper */
function cabin(a, x0, x1, y0, y1, z0, z1, glass = true) {
  a.box(x0, y0, z0, x1, y1, z1);
  if (glass) {
    a.frame(x0 + 25, z0 + (z1 - z0) * 0.2, x1 - 25, z1 - (z1 - z0) * 0.08, y0 - 10, y0 + 2, 30);
    for (const sx of [x0 - 10, x1 + 2]) a.box(sx, y0 + (y1 - y0) * 0.1, z0 + (z1 - z0) * 0.25, sx + 8, y1 - (y1 - y0) * 0.1, z1 - (z1 - z0) * 0.15);
  }
  a.box(x0 - 20, y0 - 25, z1, x1 + 20, y1 + 10, z1 + 25);
  a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** an open ROPS frame: four posts and a roof */
function rops(a, x0, x1, y0, y1, z0, z1) {
  for (const x of [x0, x1]) for (const y of [y0, y1]) a.tube([[x, y, z0], [x, y, z1]], [14, 14], 6);
  a.box(x0 - 15, y0 - 15, z1, x1 + 15, y1 + 15, z1 + 22); a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** a hydraulic cylinder between two points (barrel and rod) */
function hyd(a, p, q, r) {
  const mid = [p[0] + (q[0] - p[0]) * 0.55, p[1] + (q[1] - p[1]) * 0.55, p[2] + (q[2] - p[2]) * 0.55];
  a.tube([p, mid], [r, r], 8); a.tube([mid, q], [r * 0.55, r * 0.55], 6);
}
/** a ladder on the side of a machine: two rails and rungs */
function ladder(a, x, y0, y1, z0, z1, wd = 360) {
  a.tube([[x, y0, z0], [x, y0, z1]], [12, 12], 5); a.tube([[x + wd, y0, z0], [x + wd, y0, z1]], [12, 12], 5);
  const n = m.max(3, m.round((z1 - z0) / 300)); for (let i = 1; i < n; i++) a.xcyl(x, x + wd, y0, z0 + ((z1 - z0) * i) / n, 8, 5);
}
/** warning beacon and work lights */
function lamps(a, cx, y, z, w) { a.cyl(cx, y, z, z + 110, 55, 10); for (const sx of [-1, 1]) a.box(cx + sx * w - 70, y - 20, z - 30, cx + sx * w + 70, y + 20, z + 50); }

// ------------------------------------------------------------------------------------------------ excavators
/** A hydraulic excavator in transport posture. o: wheeled, zt (zero tail), blade, lt (track length fraction), hr (high reach), lr (long reach), bw (bucket width), two (two-piece boom), nt (teeth), jaw */
function excav(a, o = {}) {
  const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a;
  a.outline();
  const wheeled = !!o.wheeled;
  const rW = H * 0.17, th = wheeled ? rW * 1.5 : H * (o.th ?? 0.27), tw = W * (o.tw ?? 0.22);
  const yT1 = -D * 0.05, yT0 = yT1 - D * (o.lt ?? 0.4), hz0 = Z0 + th;
  const hh = H * 0.27, hw = W * 0.42, y0h = -D * 0.36;
  // undercarriage
  if (!wheeled) {
    for (const sx of [-1, 1]) track(a, cx + sx * (W / 2 - tw / 2), tw, yT0, yT1, th, Z0);
    a.box(X0 + tw, yT0 + th, Z0 + th * 0.25, X1 - tw, yT1 - th * 0.4, hz0);
  } else {
    a.box(X0 + W * 0.2, yT0 + rW, Z0 + rW * 0.9, X1 - W * 0.2, yT1 - rW * 0.6, hz0);
    for (const y of [yT0 + rW * 1.1, yT1 - rW * 1.2]) { a.xcyl(X0 + W * 0.12, X1 - W * 0.12, y, Z0 + rW, rW * 0.2, 10); for (const sx of [-1, 1]) tyre(a, cx + sx * (W / 2 - W * 0.1), y, rW, W * 0.2); }
    if (o.outrig) for (const sx of [-1, 1]) { a.box(cx + sx * (W / 2 - W * 0.04) - 90, yT1 - 140, Z0, cx + sx * (W / 2 - W * 0.04) + 90, yT1 + 60, hz0 - rW * 0.3); a.rect(cx + sx * (W / 2 - W * 0.04) - 90, yT1 - 140, cx + sx * (W / 2 - W * 0.04) + 90, yT1 + 60, 'EQUIP-DETAIL'); }
  }
  if (o.blade) { const bx = o.blade; a.box(X0 + 10, yT0 - bx * 0.9, Z0, X1 - 10, yT0 - bx * 0.15, Z0 + th * 1.05); for (const sx of [-1, 1]) a.box(cx + sx * W * 0.28 - 25, yT0 - bx * 0.2, Z0 + th * 0.3, cx + sx * W * 0.28 + 25, yT0 + th * 0.8, Z0 + th * 0.7); a.rect(X0 + 10, yT0 - bx * 0.9, X1 - 10, yT0 - bx * 0.15, 'EQUIP-DETAIL'); }
  // house
  a.cyl(cx, -D * 0.16, hz0 - th * 0.12, hz0, m.min(W * 0.34, D * 0.14), 18); a.circ(cx, -D * 0.16, m.min(W * 0.34, D * 0.14), 'EQUIP-DETAIL');
  if (o.zt) {
    const R = m.min(W * 0.46, D * 0.2); a.cyl(cx, -D * 0.2, hz0, hz0 + hh * 0.9, R, 22); a.circ(cx, -D * 0.2, R, 'EQUIP-DETAIL');
    a.ell(cx, -D * 0.14, hz0 + hh * 0.5, R * 0.95, R * 0.9, hh * 0.45, 16, 8);
  } else {
    a.box(cx - hw, -D * 0.1, hz0, cx + hw, YF * 0 - 4 + 0, hz0 + hh * 0.95);                 // counterweight
    a.ell(cx, -D * 0.05, hz0 + hh * 0.5, hw * 0.98, D * 0.06, hh * 0.45, 14, 8);
    a.box(cx - hw, y0h, hz0, cx + hw, -D * 0.1, hz0 + hh * 0.62);                              // engine hood
    for (let i = 0; i < 4; i++) a.box(cx + hw * 0.1 + i * hw * 0.2, -D * 0.2, hz0 + hh * 0.62, cx + hw * 0.1 + i * hw * 0.2 + hw * 0.1, -D * 0.12, hz0 + hh * 0.7);
    a.rect(cx - hw, y0h, cx + hw, 0, 'EQUIP-DETAIL'); a.line(cx - hw, -D * 0.1, cx + hw, -D * 0.1, 'EQUIP-DETAIL');
  }
  a.cyl(cx + W * 0.3, -D * 0.12, hz0 + hh * 0.6, hz0 + hh * 1.35, m.max(18, W * 0.015), 8);
  // cab on the left, with a guard
  const cL = cx - hw, cR = cx - hw * 0.08, cY0 = y0h, cY1 = y0h + D * 0.17, cZ1 = hz0 + hh * (o.hr ? 1.6 : 1.4);
  cabin(a, cL, cR, cY0, cY1, hz0 + hh * 0.05, cZ1);
  if (o.guard) for (const x of [cL, cR]) { a.tube([[x, cY0 - 20, hz0 + hh * 0.7], [x, cY0 - 20, cZ1 + 30]], [10, 10], 5); }
  // boom, stick, cylinders
  const bx = cx + W * 0.06, rb = H * (o.lr ? 0.032 : 0.042);
  const foot = [bx, y0h + D * 0.02, hz0 + hh * 0.45];
  let kn, sEnd;
  if (o.hr) {
    const p1 = [bx, -D * 0.46, Z0 + H * 0.55], p2 = [bx, -D * 0.55, Z1 - rb * 2];
    a.tube([foot, p1, p2], [rb * 1.2, rb * 1.3, rb], 10); kn = p2; sEnd = [bx, -D * 0.78, Z0 + H * 0.78];
    a.tube([kn, [bx, -D * 0.68, Z0 + H * 0.93], sEnd], [rb * 0.9, rb * 0.8, rb * 0.6], 8);
    for (const sx of [-1, 1]) hyd(a, [bx + sx * rb * 2.4, y0h + D * 0.04, hz0 + hh * 0.8], [bx + sx * rb * 1.5, -D * 0.43, Z0 + H * 0.5], rb * 0.5);
    const jx = bx, jy = sEnd[1] - D * 0.04;
    prismX(a, [[jy + 90, sEnd[2] + 160], [jy - 280, sEnd[2] - 20], [jy - 380, sEnd[2] - 520], [jy + 20, sEnd[2] - 500]], jx - W * 0.05, jx + W * 0.05);
    a.box(jx - W * 0.05, jy - 520, sEnd[2] - 680, jx + W * 0.05, jy - 220, sEnd[2] - 440);
    a.rect(jx - W * 0.05, jy - 520, jx + W * 0.05, jy + 90);
  } else {
    const kY = o.lr ? -D * 0.5 : -D * 0.56;
    kn = [bx, kY, Z1 - rb * 1.4];
    const mid = [bx, (foot[1] + kY) / 2, (foot[2] + kn[2]) / 2 + H * 0.06];
    const pts = o.two ? [foot, mid, [bx, kY + D * 0.04, Z1 - rb * 3.2], kn] : [foot, mid, kn];
    a.tube(pts, o.two ? [rb * 1.2, rb * 1.3, rb * 1.1, rb * 0.9] : [rb * 1.2, rb * 1.3, rb * 0.9], 10);
    sEnd = [bx, o.lr ? -D * 0.93 : -D * 0.86, Z0 + H * (o.lr ? 0.2 : 0.3)];
    a.tube([kn, sEnd], [rb * 0.9, rb * 0.6], 8);
    for (const sx of [-1, 1]) hyd(a, [bx + sx * rb * 2.3, y0h + D * 0.04, hz0 + hh * 0.8], [bx + sx * rb * 1.5, mid[1] - D * 0.02, mid[2] - rb * 0.2], rb * 0.52);
    hyd(a, [bx, mid[1] + D * 0.02, mid[2] + rb * 1.6], [bx, kY - D * 0.06, kn[2] - rb * 0.4], rb * 0.5);
    hyd(a, [bx, kY - D * 0.08, kn[2] + rb * 0.6], [bx, sEnd[1] + D * 0.03, sEnd[2] + H * 0.08], rb * 0.42);
    const bw = o.bw ?? W * 0.38, bd = D * (o.lr ? 0.05 : 0.09), bh = H * (o.lr ? 0.12 : 0.2);
    scoop(a, bx, YF + D * 0.01, Z0 + H * 0.06, bw, bd, bh, o.nt ?? m.max(2, m.round(bw / 340)));
    a.tube([[bx, sEnd[1], sEnd[2]], [bx, YF + D * 0.04, Z0 + H * 0.12 + bh * 0.4]], [rb * 0.5, rb * 0.5], 6);
    a.line(bx, kn[1], bx, sEnd[1], 'EQUIP-DETAIL');
  }
  a.circ(bx, y0h, rb, 'EQUIP-DETAIL');
  a.log('Added the tracks or wheels, upper structure, cab, counterweight, boom, stick, cylinders and bucket (plan and 3D).');
}
const exDesc = (v) => `${v.wheeled ? 'Wheeled' : v.zt ? 'Zero tail swing crawler' : v.hr ? 'High reach demolition' : v.lr ? 'Long reach crawler' : 'Crawler'} excavator, ${v.label.split(',')[0]}, in transport posture: ${v.wheeled ? 'axles and tyres' : 'tracks'}, upper structure, cab, counterweight, boom and stick with cylinders${v.hr ? ' and a jaw' : ' and a bucket'}.`;
// ------------------------------------------------------------------------------------------------ haulage
/** a dump body as a side-profile prism with ribs. (yA front, yB rear), floor heights zA (front) zB (rear), top zT */
function dumpBody(a, x0, x1, yA, yB, zA, zB, zT, ribs = 5, t = 60) {
  prismX(a, [[yA, zA], [yB, zB], [yB, zT], [yA, zT]], x0, x1);
  for (let i = 0; i <= ribs; i++) { const y = yA + ((yB - yA) * i) / ribs; for (const x of [x0 - 14, x1]) a.box(x, y - 22, zB + (zA - zB) * (1 - i / ribs) * 0.9 + 100, x + 14, y + 22, zT - 20); }
  a.box(x0 - 20, yA, zT - 40, x1 + 20, yB, zT);
  a.rect(x0, yA, x1, yB, 'EQUIP-DETAIL'); a.line(x0, (yA + yB) / 2, x1, (yA + yB) / 2, 'EQUIP-DETAIL');
}
/** rigid off-highway dump truck */
/** a roller drum across the machine: axle height = radius above z0 */
function drum(a, cx, y, rD, wD, pad = 0, zc = null, nf = 20) {
  zc = zc ?? a.Z0 + rD;
  a.xcyl(cx - wD / 2, cx + wD / 2, y, zc, rD, 28); a.xcyl(cx - wD / 2 - 30, cx + wD / 2 + 30, y, zc, rD * 0.3, 12);
  a.rect(cx - wD / 2, y - rD, cx + wD / 2, y + rD, 'EQUIP-DETAIL');
  if (pad) { const rows = m.max(4, m.round(wD / 220)); for (let k = 0; k < rows; k++) { const x = cx - wD / 2 + (wD * (k + 0.5)) / rows; for (let i = 0; i < nf; i++) { const g = (i / nf) * PI * 2 + (k % 2) * PI / nf; const px = x, py = y + m.cos(g) * rD, pz = zc + m.sin(g) * rD; a.tube([[px, py, pz], [px, py + m.cos(g) * pad, pz + m.sin(g) * pad]], [26, 18], 5); } } }
}
/** ride-on roller, single drum articulated (o.pad = padfoot) or tandem (o.tandem) */

const I = 25.4;
/** a row of n bolt heads along x at (y, z) */
function boltsX(a, x0, x1, y, z, n, r = 16, up = 14) { for (let i = 0; i < n; i++) a.cyl(x0 + ((x1 - x0) * (i + 0.5)) / n, y, z, z + up, r, 6); }
/** short chain links along a line from p to q */
function chain(a, p, q, n, r = 12) { for (let i = 0; i < n; i++) { const f0 = i / n, f1 = (i + 0.68) / n, P = [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * f0), Q = [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * f1); a.tube([P, Q], [r * (i % 2 ? 1 : 0.8), r * (i % 2 ? 1 : 0.8)], 6); } }
/** truck chassis, wheels and forward cab. o.ax = axle y fractions of D, o.cl = cab length fraction, o.rr = tyre radius fraction of H. returns {fz, r, tw} */
function truckFront(a, o = {}) {
  const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a;
  const r = H * (o.rr ?? 0.17), tw = W * 0.12, fz = Z0 + r * 1.55, ax = o.ax ?? [0.82, 0.22, 0.1], cl = o.cl ?? 0.17;
  for (const f of ax) { for (const sx of [-1, 1]) { tyre(a, cx + sx * (W / 2 - tw), -D * f, r, tw); if (f < 0.45) tyre(a, cx + sx * (W / 2 - tw * 2.1), -D * f, r, tw); } a.xcyl(cx - W * 0.42, cx + W * 0.42, -D * f, Z0 + r, r * 0.12, 8); }
  a.box(cx - W * 0.3, -D * 0.99, fz - 80, cx + W * 0.3, -D * 0.02, fz + 100);
  cabin(a, cx - W * 0.44, cx + W * 0.44, -D * 0.99, -D * (0.99 - cl), fz + 80, fz + H * (o.ch ?? 0.48));
  a.box(cx - W * 0.4, -D * 0.995, Z0 + r * 0.9, cx + W * 0.4, -D * 0.975, Z0 + r * 1.3);
  for (const sx of [-1, 1]) a.box(cx + sx * W * 0.3 - 60, -D * 0.995, fz + H * 0.14, cx + sx * W * 0.3 + 60, -D * 0.985, fz + H * 0.2);
  return { fz, r, tw };
}
/** a horizontal tank along y between y0 and y1, radius tr, centre height tz, with baffle bands */
function tankY(a, y0, y1, cx, tz, tr, bands = 3) {
  a.ycyl(y0, y1, cx, tz, tr, 24); a.ell(cx, y0, tz, tr, tr * 0.25, tr, 14, 6); a.ell(cx, y1, tz, tr, tr * 0.25, tr, 14, 6);
  for (let i = 1; i <= bands; i++) { const y = y0 + ((y1 - y0) * i) / (bands + 1); a.ycyl(y - 18, y + 18, cx, tz, tr + 12, 20); }
  a.rect(cx - tr, y0, cx + tr, y1, 'EQUIP-DETAIL');
}

// ------------------------------------------------------------------------------------------------ excavators
const EXC = [
  fam({ cat: 'earthmoving/excavators', title: 'Generic swamp excavator',
    desc: (v) => `Wide-track marsh excavator, ${v.label}: extra-wide pontoon track frames with ribbed shoes, an upper structure with a cab and counterweight, and a two-piece boom with cylinders and a wide bucket.`,
    build: (a, v) => { excav(a, { tw: 0.3, th: 0.3, lt: 0.52, two: 1, bw: a.W * 0.36, nt: 0 }); const { X0, X1, Z0, D, H } = a; for (const sx of [-1, 1]) for (let i = 1; i < 9; i++) a.box(a.cx + sx * (a.W / 2 - a.W * 0.15) - a.W * 0.15, -D * 0.05 - D * 0.52 + (D * 0.52 * i) / 9 - 8, Z0 + H * 0.3 - 6, a.cx + sx * (a.W / 2 - a.W * 0.15) + a.W * 0.15, -D * 0.05 - D * 0.52 + (D * 0.52 * i) / 9 + 8, Z0 + H * 0.3 + 14); },
    vs: [['14 ton class, marsh', 124, 300, 112, 0, {}], ['20 ton class, marsh', 148, 385, 122, 0, {}], ['30 ton class, marsh', 164, 430, 134, 0, {}], ['45 ton class, marsh', 184, 480, 150, 0, {}]] }),
  fam({ cat: 'earthmoving/excavators', title: 'Generic electric compact excavator',
    desc: (v) => `Battery-electric zero tail swing excavator, ${v.label}: rubber tracks, a dozer blade, a round upper structure with a battery cover and a charging socket, a cab frame, boom and stick with cylinders and a bucket.`,
    build: (a, v) => { excav(a, { zt: true, blade: v.bl, lt: 0.36, tw: 0.2 }); const { cx, Z0, D, H, W } = a; const R = m.min(W * 0.46, D * 0.2), hz0 = Z0 + H * 0.27, hh = H * 0.27;
      a.box(cx + R - 30, -D * 0.2 - 90, hz0 + hh * 0.25, cx + R + 20, -D * 0.2 + 90, hz0 + hh * 0.55); a.cyl(cx, -D * 0.2, hz0 + hh * 0.9, hz0 + hh * 0.99, R * 0.55, 16); a.circ(cx, -D * 0.2, R * 0.55, 'EQUIP-DETAIL'); },
    vs: [['1.5 ton class, 4 kWh pack', 38, 126, 88, 0, { bl: 150 }], ['2.5 ton class, 8 kWh pack', 49, 150, 91, 0, { bl: 180 }], ['3.5 ton class, 14 kWh pack', 59, 170, 95, 0, { bl: 200 }], ['5 ton class, 22 kWh pack', 63, 196, 100, 0, { bl: 205 }]] }),
  fam({ cat: 'earthmoving/excavators', title: 'Generic pedestal rock breaker boom',
    desc: (v) => `Fixed rock breaker boom, ${v.label}: a base plate with anchor bolts, a slewing column, a power pack housing, a two-piece boom and stick with three cylinders and a hammer with a chisel.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      a.box(X0 + 20, -D * 0.3, Z0, X1 - 20, -D * 0.02, Z0 + H * 0.06);
      for (const sx of [-1, 1]) for (const y of [-D * 0.26, -D * 0.06]) a.cyl(cx + sx * (W * 0.4), y, Z0 + H * 0.06, Z0 + H * 0.085, 45, 8);
      a.cyl(cx, -D * 0.16, Z0 + H * 0.06, Z0 + H * 0.3, W * 0.26, 18);
      a.box(cx - W * 0.32, -D * 0.28, Z0 + H * 0.3, cx + W * 0.32, -D * 0.04, Z0 + H * 0.45);
      const rb = H * 0.045, foot = [cx, -D * 0.2, Z0 + H * 0.42], kn = [cx, -D * 0.46, Z1 - rb * 1.4], tip = [cx, -D * 0.9, Z0 + H * 0.52];
      a.tube([foot, [cx, -D * 0.33, Z0 + H * 0.78], kn], [rb * 1.2, rb * 1.3, rb], 10); a.tube([kn, tip], [rb * 0.9, rb * 0.65], 8);
      for (const sx of [-1, 1]) hyd(a, [cx + sx * rb * 2, -D * 0.12, Z0 + H * 0.4], [cx + sx * rb * 1.5, -D * 0.33, Z0 + H * 0.74], rb * 0.5);
      hyd(a, [cx, -D * 0.33, Z0 + H * 0.88], [cx, -D * 0.6, Z1 - rb * 0.6], rb * 0.45);
      a.box(cx - W * 0.13, tip[1] - 130, Z0 + H * 0.2, cx + W * 0.13, tip[1] + 130, tip[2] + 60);
      a.cone(cx, tip[1], Z0 + 8, Z0 + H * 0.22, W * 0.02, W * 0.05, 10); a.cone(cx, tip[1], Z0, Z0 + 12, W * 0.01, W * 0.03, 8);
      a.circ(cx, -D * 0.16, W * 0.26, 'EQUIP-DETAIL'); a.line(cx, -D * 0.16, cx, tip[1], 'EQUIP-DETAIL'); a.rect(cx - W * 0.13, tip[1] - 130, cx + W * 0.13, tip[1] + 130, 'EQUIP-DETAIL');
      a.log('Added the base plate with bolts, slewing column, power pack, two-piece boom, stick, cylinders and breaker hammer with chisel (plan and 3D).');
    }, vs: [['5 m reach, grizzly station', 68, 215, 118, 0, {}], ['7 m reach, grizzly station', 78, 290, 138, 0, {}], ['9 m reach, crusher station', 88, 370, 158, 0, {}], ['11 m reach, crusher station', 98, 450, 178, 0, {}]] }),
  fam({ cat: 'earthmoving/excavators', title: 'Generic walk-behind chain trencher',
    desc: (v) => `Walk-behind trencher, ${v.label}: two large rear wheels, a frame, an engine with a fuel tank and exhaust, handlebars with controls, and an inclined digging boom with a toothed chain and a lift cylinder.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.18, wd = W * 0.16;
      for (const sx of [-1, 1]) tyre(a, cx + sx * (W / 2 - wd / 2), -D * 0.34, r, wd);
      a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.34, Z0 + r, r * 0.2, 8);
      a.box(cx - W * 0.3, -D * 0.6, Z0 + H * 0.22, cx + W * 0.3, -D * 0.14, Z0 + H * 0.36);
      a.box(cx - W * 0.28, -D * 0.5, Z0 + H * 0.36, cx + W * 0.2, -D * 0.24, Z0 + H * 0.62); a.cyl(cx + W * 0.1, -D * 0.28, Z0 + H * 0.62, Z0 + H * 0.78, 22, 8);
      a.box(cx + W * 0.14, -D * 0.5, Z0 + H * 0.36, cx + W * 0.32, -D * 0.4, Z0 + H * 0.5);
      for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.28, -D * 0.2, Z0 + H * 0.4], [cx + sx * W * 0.36, -D * 0.06, Z0 + H * 0.74], [cx + sx * W * 0.4, -D * 0.01, Z0 + H * 0.9]], [14, 14, 14], 6);
      a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.012, Z0 + H * 0.9, 16, 8); a.box(cx - W * 0.12, -D * 0.05, Z0 + H * 0.84, cx + W * 0.12, -D * 0.01, Z0 + H * 0.94);
      prismX(a, [[-D * 0.97, Z0 + 12], [-D * 0.92, Z0 + 12], [-D * 0.5, Z0 + H * 0.42], [-D * 0.57, Z0 + H * 0.52]], cx - 55, cx + 55);
      for (let i = 0; i < 9; i++) { const f = i / 9; a.box(cx - 70, -D * 0.97 + f * D * 0.45 - 12, Z0 + 10 + f * H * 0.4, cx + 70, -D * 0.97 + f * D * 0.45 + 12, Z0 + 40 + f * H * 0.4); }
      a.xcyl(cx - 60, cx + 60, -D * 0.945, Z0 + H * 0.07, H * 0.06, 12); a.xcyl(cx - 60, cx + 60, -D * 0.52, Z0 + H * 0.47, H * 0.05, 10);
      hyd(a, [cx, -D * 0.5, Z0 + H * 0.37], [cx, -D * 0.68, Z0 + H * 0.3], 22);
      a.rect(cx - 55, YF, cx + 55, -D * 0.5, 'EQUIP-DETAIL'); a.rect(cx - W * 0.3, -D * 0.6, cx + W * 0.3, -D * 0.14, 'EQUIP-DETAIL');
      a.log('Added the rear wheels, frame, engine and tank, handlebars, inclined digging boom with a toothed chain and the lift cylinder (plan and 3D).');
    }, vs: [['4 ft depth, 4 in chain, 13 hp', 30, 80, 46, 0, {}], ['4 ft depth, 6 in chain, 20 hp', 34, 92, 50, 0, {}], ['5 ft depth, 8 in chain, 25 hp', 38, 104, 54, 0, {}], ['6 ft depth, 8 in chain, 35 hp', 42, 118, 60, 0, {}]] }),
  fam({ cat: 'earthmoving/excavators', title: 'Generic dragline bucket, earthworks',
    desc: (v) => `Dragline bucket, ${v.label}: an open bucket shell with a toothed lip, an arch over the top, hoist chains meeting at a ring, and drag chains to a hitch at the front.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      scoop(a, cx, YF + 170, Z0 + 20, W * 0.84, D * 0.62, H * 0.48, 7, 2);
      for (let i = 0; i < 5; i++) a.box(cx - W * 0.4, YF + 220 + i * D * 0.12, Z0, cx + W * 0.4, YF + 250 + i * D * 0.12, Z0 + 24);
      boltsX(a, cx - W * 0.4, cx + W * 0.4, YF + 200, Z0 + H * 0.12, 10, 18, 20);
      a.tube([[cx - W * 0.41, -D * 0.4, Z0 + H * 0.46], [cx - W * 0.3, -D * 0.34, Z1 - H * 0.2], [cx + W * 0.3, -D * 0.34, Z1 - H * 0.2], [cx + W * 0.41, -D * 0.4, Z0 + H * 0.46]], [H * 0.035, H * 0.035, H * 0.035, H * 0.035], 8);
      for (const sx of [-1, 1]) chain(a, [cx + sx * W * 0.3, -D * 0.34, Z1 - H * 0.2], [cx, -D * 0.3, Z1 - H * 0.05], 10, H * 0.022);
      a.xcyl(cx - 60, cx + 60, -D * 0.3, Z1 - H * 0.04, H * 0.04, 10);
      for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.42, -D * 0.66, Z0 + H * 0.3], [cx + sx * W * 0.2, YF + D * 0.18, Z0 + H * 0.32], [cx, YF + 60, Z0 + H * 0.34]], [H * 0.022, H * 0.022, H * 0.022], 6);
      a.xcyl(cx - 70, cx + 70, YF + 40, Z0 + H * 0.34, H * 0.04, 10);
      a.line(cx, YF + 60, cx, -D * 0.34, 'EQUIP-DETAIL');
      a.log('Added the bucket shell with lip and teeth, side plates, arch, hoist chains with a ring and the drag chains with a hitch (plan and 3D).');
    }, vs: [['5 yd3 class', 72, 84, 58, 0, { }], ['10 yd3 class', 96, 108, 74, 0, { }], ['20 yd3 class', 126, 140, 94, 0, { }], ['40 yd3 class', 160, 176, 118, 0, { }]] }),
  fam({ cat: 'earthmoving/excavators', title: 'Generic towable backhoe',
    desc: (v) => `Trailer-mounted backhoe, ${v.label}: a drawbar with a coupler and jack, two tyres with mudguards, an engine, a seat, a swing post, a boom and stick folded for transport with a bucket, and two stabilizer legs.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.15, wd = W * 0.14;
      for (const sx of [-1, 1]) { tyre(a, cx + sx * (W / 2 - wd / 2), -D * 0.4, r, wd); a.box(cx + sx * (W / 2 - wd / 2) - wd * 0.6, -D * 0.4 - r * 1.1, Z0 + r * 1.7, cx + sx * (W / 2 - wd / 2) + wd * 0.6, -D * 0.4 + r * 1.1, Z0 + r * 1.85); }
      a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.4, Z0 + r, r * 0.15, 8);
      a.box(cx - W * 0.32, -D * 0.7, Z0 + H * 0.2, cx + W * 0.32, -D * 0.06, Z0 + H * 0.32);
      a.tube([[cx - W * 0.2, -D * 0.7, Z0 + H * 0.26], [cx, YF + 80, Z0 + H * 0.27], [cx + W * 0.2, -D * 0.7, Z0 + H * 0.26]], [24, 24, 24], 6);
      a.box(cx - 60, YF + 10, Z0 + H * 0.2, cx + 60, YF + 110, Z0 + H * 0.33); a.cyl(cx, YF + 160, Z0, Z0 + H * 0.2, 28, 8);
      a.box(cx - W * 0.28, -D * 0.64, Z0 + H * 0.32, cx + W * 0.28, -D * 0.4, Z0 + H * 0.56); a.cyl(cx + W * 0.18, -D * 0.6, Z0 + H * 0.56, Z0 + H * 0.7, 22, 8);
      a.box(cx - W * 0.14, -D * 0.38, Z0 + H * 0.36, cx + W * 0.14, -D * 0.28, Z0 + H * 0.46); a.box(cx - W * 0.14, -D * 0.28, Z0 + H * 0.36, cx + W * 0.14, -D * 0.26, Z0 + H * 0.62);
      a.cyl(cx, -D * 0.1, Z0 + H * 0.32, Z0 + H * 0.6, W * 0.09, 12);
      const rb = H * 0.04, foot = [cx, -D * 0.1, Z0 + H * 0.56], kn = [cx, -D * 0.3, Z1 - rb * 1.2], end = [cx, -D * 0.55, Z0 + H * 0.74];
      a.tube([foot, [cx, -D * 0.2, Z0 + H * 0.84], kn], [rb * 1.2, rb * 1.3, rb], 8); a.tube([kn, end], [rb * 0.9, rb * 0.6], 8);
      hyd(a, [cx + rb * 2, -D * 0.1, Z0 + H * 0.58], [cx + rb * 1.5, -D * 0.2, Z0 + H * 0.82], rb * 0.5);
      scoop(a, cx, -D * 0.6, Z0 + H * 0.58, W * 0.22, D * 0.06, H * 0.16, 3);
      for (const sx of [-1, 1]) { a.tube([[cx + sx * W * 0.3, -D * 0.1, Z0 + H * 0.3], [cx + sx * W * 0.45, -D * 0.1, Z0 + 40]], [26, 22], 6); a.box(cx + sx * W * 0.45 - 90, -D * 0.1 - 90, Z0, cx + sx * W * 0.45 + 90, -D * 0.1 + 90, Z0 + 40); }
      a.rect(cx - W * 0.32, -D * 0.7, cx + W * 0.32, -D * 0.06, 'EQUIP-DETAIL'); a.line(cx, YF, cx, -D * 0.7, 'EQUIP-DETAIL'); a.circ(cx, -D * 0.1, W * 0.09, 'EQUIP-DETAIL');
      a.log('Added the drawbar with coupler and jack, tyres with mudguards, engine, seat, swing post, folded boom, stick and bucket, and the stabilizer legs (plan and 3D).');
    }, vs: [['9 ft dig depth', 56, 140, 74, 0, {}], ['11 ft dig depth', 62, 156, 82, 0, {}], ['13 ft dig depth', 68, 172, 90, 0, {}], ['15 ft dig depth', 74, 190, 98, 0, {}]] }),
];

// ------------------------------------------------------------------------------------------------ loaders and implements
const LOD = [
  fam({ cat: 'earthmoving/loaders', title: 'Generic towed scraper',
    desc: (v) => `Pull-type scraper, ${v.label}: a gooseneck drawbar with a hitch eye, a bowl with side walls, a rear push wall and a cutting edge, a lifting apron with cylinders and two large tyres on an axle.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.3, wd = W * 0.14, bz = Z0 + H * 0.2, bt = Z0 + H * 0.62, bw = W * 0.62;
      for (const sx of [-1, 1]) tyre(a, cx + sx * (W / 2 - wd / 2), -D * 0.2, r, wd);
      a.xcyl(cx - W * 0.46, cx + W * 0.46, -D * 0.2, Z0 + r, r * 0.16, 10);
      a.box(cx - bw / 2, -D * 0.64, bz, cx + bw / 2, -D * 0.08, bz + 60);
      for (const sx of [-1, 1]) a.box(cx + sx * bw / 2 - (sx > 0 ? 40 : 0), -D * 0.64, bz, cx + sx * bw / 2 + (sx < 0 ? 40 : 0), -D * 0.08, bt);
      a.box(cx - bw / 2, -D * 0.1, bz, cx + bw / 2, -D * 0.06, bt);
      a.box(cx - bw / 2 - 20, -D * 0.69, bz - 40, cx + bw / 2 + 20, -D * 0.64, bz + 40);
      a.box(cx - bw / 2, -D * 0.64, bz + 120, cx + bw / 2, -D * 0.62, bt - 100);
      for (const sx of [-1, 1]) { a.tube([[cx + sx * bw * 0.5, -D * 0.5, bt - 60], [cx + sx * W * 0.12, -D * 0.82, Z0 + H * 0.78], [cx + sx * W * 0.03, YF + 90, Z0 + H * 0.64]], [58, 50, 44], 8); hyd(a, [cx + sx * bw * 0.46, -D * 0.5, bz + H * 0.1], [cx + sx * bw * 0.46, -D * 0.64, bt - 90], 34); }
      a.xcyl(cx - 110, cx + 110, YF + 70, Z0 + H * 0.64, 40, 10); a.box(cx - 90, YF + 10, Z0 + H * 0.6, cx + 90, YF + 110, Z0 + H * 0.68);
      a.rect(cx - bw / 2, -D * 0.69, cx + bw / 2, -D * 0.06, 'EQUIP-DETAIL'); a.line(cx - bw / 2, -D * 0.64, cx + bw / 2, -D * 0.64, 'EQUIP-DETAIL');
      a.log('Added the gooseneck drawbar, bowl with walls, push wall and cutting edge, apron with cylinders and the two tyres on an axle (plan and 3D).');
    }, vs: [['8 yd3 bowl', 104, 250, 84, 0, {}], ['12 yd3 bowl', 112, 280, 92, 0, {}], ['16 yd3 bowl', 120, 310, 100, 0, {}], ['24 yd3 bowl', 136, 360, 112, 0, {}]] }),
  fam({ cat: 'earthmoving/loaders', title: 'Generic stump grinder',
    desc: (v) => `Stump grinder, ${v.label}: ${v.tracks ? 'two rubber tracks' : 'two large rear wheels and front casters'}, an engine hood, handlebars, a swing arm and a toothed cutter wheel under a guard hood.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      if (v.tracks) for (const sx of [-1, 1]) track(a, cx + sx * (W / 2 - W * 0.14), W * 0.24, -D * 0.74, -D * 0.12, H * 0.3, Z0);
      else { for (const sx of [-1, 1]) { tyre(a, cx + sx * (W / 2 - W * 0.08), -D * 0.3, H * 0.2, W * 0.14); tyre(a, cx + sx * W * 0.28, -D * 0.6, H * 0.1, W * 0.08); } a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.3, Z0 + H * 0.2, 20, 8); }
      a.box(cx - W * 0.3, -D * 0.74, Z0 + H * 0.28, cx + W * 0.3, -D * 0.12, Z0 + H * 0.44);
      a.box(cx - W * 0.26, -D * 0.54, Z0 + H * 0.44, cx + W * 0.26, -D * 0.2, Z0 + H * 0.66); a.cyl(cx + W * 0.16, -D * 0.28, Z0 + H * 0.66, Z0 + H * 0.78, 24, 8);
      for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.26, -D * 0.2, Z0 + H * 0.46], [cx + sx * W * 0.34, -D * 0.06, Z0 + H * 0.8], [cx + sx * W * 0.36, -D * 0.01, Z0 + H * 0.9]], [14, 14, 14], 6);
      a.xcyl(cx - W * 0.37, cx + W * 0.37, -D * 0.012, Z0 + H * 0.9, 16, 8);
      const rc = H * 0.34, zc = Z0 + rc * 0.9, yw = YF + 60;
      for (const sx of [-1, 1]) a.tube([[cx + sx * rc * 0.45, -D * 0.74, Z0 + H * 0.4], [cx + sx * rc * 0.45, yw + 100, zc]], [34, 28], 6);
      a.ycyl(yw, yw + 50, cx, zc, rc, 28); a.ycyl(yw - 20, yw + 90, cx, zc, rc * 0.25, 10);
      for (let i = 0; i < 14; i++) { const g = (i / 14) * PI * 2; a.box(cx + m.cos(g) * rc - 22, yw - 20, zc + m.sin(g) * rc - 22, cx + m.cos(g) * rc + 22, yw + 70, zc + m.sin(g) * rc + 22); }
      a.box(cx - rc * 0.95, yw - 30, zc + rc * 0.62, cx + rc * 0.95, yw + 110, zc + rc * 1.05);
      a.rect(cx - rc, yw - 20, cx + rc, yw + 70, 'EQUIP-DETAIL'); a.rect(cx - W * 0.3, -D * 0.74, cx + W * 0.3, -D * 0.12, 'EQUIP-DETAIL');
      a.log('Added the tracks or wheels, engine hood, handlebars, swing arm, cutter wheel with teeth and its guard hood (plan and 3D).');
    }, vs: [['walk-behind, 20 hp, 16 in wheel', 34, 84, 46, 0, {}], ['self-propelled wheeled, 35 hp, 20 in wheel', 44, 100, 54, 0, {}], ['tracked, 60 hp, 24 in wheel', 52, 118, 62, 0, { tracks: 1 }], ['tracked, 100 hp, 27 in wheel', 64, 146, 70, 0, { tracks: 1 }]] }),
  fam({ cat: 'earthmoving/loaders', title: 'Generic stand-on compact track loader',
    desc: (v) => `Stand-on track loader, ${v.label}: two rubber tracks, an engine deck, a rear standing platform with grab handles and a control bar, lift arms with cylinders and a bucket.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      for (const sx of [-1, 1]) track(a, cx + sx * (W / 2 - W * 0.12), W * 0.22, -D * 0.74, -D * 0.1, H * 0.3, Z0);
      a.box(cx - W * 0.3, -D * 0.72, Z0 + H * 0.18, cx + W * 0.3, -D * 0.2, Z0 + H * 0.52);
      a.box(cx - W * 0.2, -D * 0.5, Z0 + H * 0.52, cx + W * 0.2, -D * 0.22, Z0 + H * 0.6);
      a.box(cx - W * 0.3, -D * 0.2, Z0 + H * 0.1, cx + W * 0.3, -D * 0.01, Z0 + H * 0.17);
      for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.26, -D * 0.2, Z0 + H * 0.17], [cx + sx * W * 0.28, -D * 0.16, Z1 - H * 0.08]], [12, 12], 6);
      a.xcyl(cx - W * 0.3, cx + W * 0.3, -D * 0.16, Z1 - H * 0.08, 14, 8); a.box(cx - W * 0.12, -D * 0.2, Z1 - H * 0.12, cx + W * 0.12, -D * 0.12, Z1 - H * 0.04);
      const top = Z0 + H * 0.74, bz = Z0 + H * 0.1;
      for (const sx of [-1, 1]) { const x = cx + sx * (W * 0.41); a.tube([[x, -D * 0.24, top], [x, -D * 0.62, top + 10], [x, -D * 0.93, bz + 40]], [32, 36, 28], 8); hyd(a, [x, -D * 0.3, Z0 + H * 0.34], [x, -D * 0.5, top - 20], 24); }
      scoop(a, cx, YF + 10, Z0 + 6, W * 0.96, D * 0.1, H * 0.24, 0);
      a.rect(cx - W * 0.3, -D * 0.2, cx + W * 0.3, -D * 0.01, 'EQUIP-DETAIL');
      a.log('Added the tracks, engine deck, standing platform with grab handles, lift arms, cylinders and bucket (plan and 3D).');
    }, vs: [['rated load 700 lb, 35 in wide', 35, 84, 52, 0, {}], ['rated load 1,000 lb, 42 in wide', 42, 92, 54, 0, {}], ['rated load 1,300 lb, 50 in wide', 50, 100, 56, 0, {}]] }),
  fam({ cat: 'earthmoving/loaders', title: 'Generic tracked power barrow',
    desc: (v) => `Tracked power barrow, ${v.label}: two rubber tracks, a tipping hopper with a lift cylinder, an engine at the rear with a fuel tank and handlebars with controls.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      for (const sx of [-1, 1]) track(a, cx + sx * (W / 2 - W * 0.13), W * 0.26, -D * 0.94, -D * 0.1, H * 0.3, Z0);
      a.box(cx - W * 0.3, -D * 0.92, Z0 + H * 0.2, cx + W * 0.3, -D * 0.14, Z0 + H * 0.38);
      const hy0 = -D * 0.97, hy1 = -D * 0.46, hz = Z0 + H * 0.38, ht = Z0 + H * 0.74;
      a.box(cx - W * 0.46, hy0, hz, cx + W * 0.46, hy1, hz + 40);
      a.box(cx - W * 0.46, hy0, hz, cx - W * 0.46 + 30, hy1, ht); a.box(cx + W * 0.46 - 30, hy0, hz, cx + W * 0.46, hy1, ht);
      a.box(cx - W * 0.46, hy0, hz, cx + W * 0.46, hy0 + 30, ht - 80); a.box(cx - W * 0.46, hy1 - 30, hz, cx + W * 0.46, hy1, ht);
      hyd(a, [cx, -D * 0.6, Z0 + H * 0.28], [cx, -D * 0.52, hz + 20], 22);
      a.box(cx - W * 0.26, -D * 0.4, Z0 + H * 0.38, cx + W * 0.26, -D * 0.16, Z0 + H * 0.6); a.cyl(cx + W * 0.14, -D * 0.2, Z0 + H * 0.6, Z0 + H * 0.7, 18, 8);
      for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.3, -D * 0.2, Z0 + H * 0.4], [cx + sx * W * 0.36, -D * 0.06, Z0 + H * 0.74], [cx + sx * W * 0.4, -D * 0.01, Z0 + H * 0.88]], [11, 11, 11], 6);
      a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.012, Z0 + H * 0.88, 12, 8);
      a.rect(cx - W * 0.46, hy0, cx + W * 0.46, hy1, 'EQUIP-DETAIL');
      a.log('Added the tracks, chassis, tipping hopper with its cylinder, engine, tank and handlebars (plan and 3D).');
    }, vs: [['600 lb load', 28, 70, 40, 0, {}], ['1,100 lb load', 32, 80, 43, 0, {}], ['1,800 lb load', 36, 92, 46, 0, {}], ['2,400 lb load, wide tracks', 40, 100, 48, 0, {}]] }),
  fam({ cat: 'earthmoving/loaders', title: 'Generic towed road grader',
    desc: (v) => `Pull-type grader, ${v.label}: a long frame beam with a hitch eye, a rotating circle ring, an angled moldboard blade with a cutting edge, two lift screws and two wheels.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.26, wd = W * 0.07, cyc = -D * 0.56, cz = Z0 + H * 0.52;
      for (const sx of [-1, 1]) tyre(a, cx + sx * (W / 2 - wd / 2 - 40), -D * 0.2, r, wd);
      a.xcyl(cx - W * 0.46, cx + W * 0.46, -D * 0.2, Z0 + r, r * 0.12, 8);
      a.box(cx - 90, -D * 0.96, cz + 20, cx + 90, -D * 0.12, cz + 140);
      a.tube([[cx, -D * 0.5, cz + 140], [cx, -D * 0.8, cz + 150], [cx, YF + 60, Z0 + H * 0.44]], [60, 50, 40], 8); a.xcyl(cx - 70, cx + 70, YF + 40, Z0 + H * 0.44, 30, 8);
      const cr = W * 0.22; for (let i = 0; i < 16; i++) { const g0 = (i / 16) * PI * 2, g1 = ((i + 1) / 16) * PI * 2; a.tube([[cx + m.cos(g0) * cr, cyc + m.sin(g0) * cr, cz], [cx + m.cos(g1) * cr, cyc + m.sin(g1) * cr, cz]], [22, 22], 6); }
      const th = 0.42, L = W * 0.45, bt = 36, ux = m.cos(th), uy = m.sin(th), nx = -uy, ny = ux;
      const P = [[cx - L * ux - bt * nx, cyc - L * uy - bt * ny], [cx + L * ux - bt * nx, cyc + L * uy - bt * ny], [cx + L * ux + bt * nx, cyc + L * uy + bt * ny], [cx - L * ux + bt * nx, cyc - L * uy + bt * ny]];
      a.prism(P, Z0 + 12, Z0 + H * 0.4); a.box(cx - 5, cyc - 5, Z0, cx + 5, cyc + 5, Z0 + 12);
      for (const sx of [-1, 1]) a.tube([[cx + sx * cr * 0.8, cyc, cz], [cx + sx * L * 0.8 * ux, cyc + sx * L * 0.8 * uy, Z0 + H * 0.3]], [22, 22], 6);
      for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.34, -D * 0.2, cz + 20], [cx + sx * W * 0.34, -D * 0.2, cz + H * 0.3]], [14, 14], 6);
      a.poly(P, 'EQUIP-DETAIL'); a.circ(cx, cyc, cr, 'EQUIP-DETAIL'); a.line(cx, YF, cx, -D * 0.12, 'EQUIP-DETAIL');
      a.log('Added the frame beam with hitch eye, circle ring, angled moldboard with cutting edge, lift screws and the two wheels (plan and 3D).');
    }, vs: [['8 ft blade', 110, 190, 62, 0, {}], ['10 ft blade', 136, 214, 66, 0, {}], ['12 ft blade', 160, 238, 70, 0, {}], ['14 ft blade', 184, 262, 74, 0, {}]] }),
  fam({ cat: 'earthmoving/loaders', title: 'Generic three-point box blade',
    desc: (v) => `Box blade implement, ${v.label}: two side plates, a rear moldboard and a front blade with cutting edges, a row of scarifier shanks, a top mast and two lower hitch pins.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      a.box(X0, YF, Z0 + 30, X0 + 30, -D * 0.04, Z0 + H * 0.55); a.box(X1 - 30, YF, Z0 + 30, X1, -D * 0.04, Z0 + H * 0.55);
      a.box(X0 + 30, -D * 0.16, Z0 + 30, X1 - 30, -D * 0.1, Z0 + H * 0.55); a.box(X0 + 30, -D * 0.14, Z0, X1 - 30, -D * 0.08, Z0 + 36);
      a.box(X0 + 30, YF + 20, Z0 + H * 0.2, X1 - 30, YF + 56, Z0 + H * 0.55); a.box(X0 + 30, YF + 20, Z0 + H * 0.1, X1 - 30, YF + 56, Z0 + H * 0.2);
      a.box(X0, YF, Z0 + H * 0.5, X1, YF + 60, Z0 + H * 0.58); a.box(X0, -D * 0.1, Z0 + H * 0.5, X1, -D * 0.04, Z0 + H * 0.58);
      const ns = m.max(3, m.round(W / 330));
      for (let i = 0; i < ns; i++) { const x = X0 + 60 + ((W - 120) * i) / (ns - 1); a.tube([[x, -D * 0.5, Z0 + H * 0.55], [x, YF + 80, Z0 + H * 0.2], [x, YF + 40, Z0 - 0]], [18, 16, 10], 6); a.line(x, YF + 60, x, -D * 0.5, 'EQUIP-DETAIL'); }
      for (const sx of [-1, 1]) { a.tube([[cx + sx * W * 0.4, -D * 0.5, Z0 + H * 0.55], [cx + sx * W * 0.16, -D * 0.46, Z1 - 20], [cx, -D * 0.46, Z1]], [24, 20, 16], 6); a.xcyl(cx + sx * W * 0.4 - 50, cx + sx * W * 0.4 + 50, -D * 0.52, Z0 + H * 0.4, 28, 8); }
      boltsX(a, X0 + 60, X1 - 60, -D * 0.08, Z0 + 4, m.round(W / 140), 14, 40); boltsX(a, X0 + 60, X1 - 60, YF + 56, Z0 + H * 0.1, m.round(W / 140), 14, 24); boltsX(a, X0 + 60, X1 - 60, -D * 0.1, Z0 + H * 0.3, m.round(W / 200), 16, 22);
      for (const sx of [-1, 1]) for (const y of [YF + 120, -D * 0.5, -D * 0.2]) a.box(cx + sx * (W / 2 - 40) - 30, y - 6, Z0 + H * 0.2, cx + sx * (W / 2 - 40) + 30, y + 6, Z0 + H * 0.52);
      a.rect(X0, YF, X1, -D * 0.04, 'EQUIP'); a.line(X0 + 30, -D * 0.14, X1 - 30, -D * 0.14, 'EQUIP-DETAIL');
      a.log('Added the side plates, rear moldboard, front blade, scarifier shanks, top mast and hitch pins (plan and 3D).');
    }, vs: [['5 ft wide, 2 shanks per ft', 66, 40, 34, 0, {}], ['6 ft wide, 2 shanks per ft', 78, 42, 36, 0, {}], ['7 ft wide, 2 shanks per ft', 90, 44, 38, 0, {}], ['8 ft wide, 2 shanks per ft', 102, 46, 40, 0, {}]] }),
];

// ------------------------------------------------------------------------------------------------ haulage
/** a trailer drawbar with an eye, from the body front (y0) to the front of the box, with a jack */
function drawbar(a, y0, zb, spread = 0.2) {
  const { cx, YF, W, Z0 } = a;
  a.tube([[cx - W * spread, y0, zb], [cx, YF + 90, zb + 20], [cx + W * spread, y0, zb]], [30, 26, 30], 6);
  a.box(cx - 80, YF + 10, zb - 40, cx + 80, YF + 130, zb + 60); a.cyl(cx, YF + 190, Z0 + 60, zb - 30, 30, 8); a.box(cx - 60, YF + 150, Z0, cx + 60, YF + 230, Z0 + 60);
}
const HAU = [
  fam({ cat: 'earthmoving/haulage', title: 'Generic towed water bowser',
    desc: (v) => `Towed water bowser, ${v.label}: a drawbar with a hitch eye and jack, a horizontal tank with baffle bands and a roof manway, ${v.ax} axle${v.ax > 1 ? 's' : ''} with mudguards, a pump engine box and a rear spray bar.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.2, wd = W * 0.1, deck = Z0 + r * 1.7, tr = m.min(W * 0.4, (Z1 - deck - 160) / 2), tz = deck + 60 + tr;
      for (let i = 0; i < v.ax; i++) { const y = -D * 0.34 - i * r * 2.2; for (const sx of [-1, 1]) { tyre(a, cx + sx * (W / 2 - wd / 2), y, r, wd); a.box(cx + sx * (W / 2 - wd / 2) - wd * 0.6, y - r * 1.1, Z0 + r * 1.85, cx + sx * (W / 2 - wd / 2) + wd * 0.6, y + r * 1.1, Z0 + r * 2.0); } a.xcyl(cx - W * 0.42, cx + W * 0.42, y, Z0 + r, r * 0.12, 8); }
      for (const sx of [-1, 1]) a.box(cx + sx * W * 0.22 - 50, -D * 0.84, deck - 80, cx + sx * W * 0.22 + 50, -D * 0.01, deck);
      tankY(a, -D * 0.8, -D * 0.1, cx, tz, tr, 3); a.cyl(cx, -D * 0.45, tz + tr, tz + tr + 110, 110, 12);
      drawbar(a, -D * 0.8, deck - 40, 0.18);
      a.box(cx - W * 0.2, -D * 0.98, deck - 20, cx + W * 0.2, -D * 0.8, deck + H * 0.14); a.cyl(cx + W * 0.1, -D * 0.9, deck + H * 0.14, deck + H * 0.24, 22, 8);
      a.box(cx - W * 0.45, -D * 0.08, deck - 60, cx + W * 0.45, -D * 0.02, deck); for (let i = 0; i < 7; i++) a.box(cx - W * 0.4 + i * W * 0.13, -D * 0.04, deck - 110, cx - W * 0.4 + i * W * 0.13 + 30, -D * 0.02, deck - 60);
      a.log('Added the drawbar with eye and jack, axles with tyres and mudguards, the tank with baffle bands and a manway, a pump engine box and a rear spray bar (plan and 3D).');
    }, vs: [['500 gal, single axle', 72, 150, 70, 0, { ax: 1 }], ['1,000 gal, single axle', 78, 180, 76, 0, { ax: 1 }], ['2,000 gal, tandem axle', 90, 230, 90, 0, { ax: 2 }], ['3,500 gal, tandem axle', 96, 280, 100, 0, { ax: 2 }]] }),
  fam({ cat: 'earthmoving/haulage', title: 'Generic vacuum excavation truck',
    desc: (v) => `Vacuum excavation truck, ${v.label}: a forward cab, a blower housing with an exhaust stack, a debris tank with end caps and baffle bands, a rear door with hinges, a hose boom on a mast with a hose coil and a rear reel.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const { fz } = truckFront(a, { ax: v.ax, cl: 0.16, rr: 0.15 });
      a.box(cx - W * 0.3, -D * 0.82, fz + 100, cx + W * 0.3, -D * 0.72, fz + H * 0.24); a.cyl(cx + W * 0.15, -D * 0.77, fz + H * 0.24, fz + H * 0.4, 70, 12);
      const tr = m.min(W * 0.46, (Z1 - fz - 400) / 2), tz = fz + 130 + tr;
      tankY(a, -D * 0.7, -D * 0.04, cx, tz, tr, 4);
      a.box(cx - tr * 0.9, -D * 0.045, tz - tr * 0.9, cx + tr * 0.9, -D * 0.01, tz + tr * 0.9); for (const sx of [-1, 1]) a.cyl(cx + sx * tr * 0.8, -D * 0.02, tz + tr * 0.9, tz + tr * 0.9 + 70, 24, 8);
      a.tube([[cx + W * 0.34, -D * 0.06, fz + 200], [cx + W * 0.34, -D * 0.06, Z1 - 120]], [40, 40], 8); a.xcyl(cx + W * 0.3, cx + W * 0.38, -D * 0.06, Z1 - 120, 50, 10);
      a.tube([[cx + W * 0.34, -D * 0.06, Z1 - 120], [cx + W * 0.32, -D * 0.35, Z1 - 60], [cx + W * 0.3, -D * 0.64, Z1 - 100]], [40, 36, 32], 8);
      a.cyl(cx - W * 0.1, -D * 0.5, tz + tr, tz + tr + 90, 150, 14); a.cyl(cx - W * 0.1, -D * 0.5, tz + tr + 90, tz + tr + 120, 100, 14);
      a.xcyl(cx - W * 0.3, cx + W * 0.3, -D * 0.025, fz + 160, 110, 16);
      a.box(cx - W * 0.38, -D * 0.1, fz + 60, cx - W * 0.28, -D * 0.04, fz + 260);
      a.line(cx, -D * 0.7, cx, 0, 'EQUIP-DETAIL');
      a.log('Added the chassis, tyres, cab, blower housing and stack, debris tank with a hinged rear door, hose boom and mast, a hose coil and a rear reel (plan and 3D).');
    }, vs: [['single axle, 6 yd3 debris tank', 90, 270, 112, 0, { ax: [0.82, 0.12] }], ['tandem axle, 10 yd3 debris tank', 96, 330, 120, 0, { ax: [0.84, 0.2, 0.09] }], ['tri-axle, 14 yd3 debris tank', 100, 372, 128, 0, { ax: [0.86, 0.24, 0.13, 0.05] }]] }),
  fam({ cat: 'earthmoving/haulage', title: 'Generic tag-along tipper trailer',
    desc: (v) => `Drawbar tipper trailer, ${v.label}: an A-frame drawbar with a hitch eye and jack, a chassis, ${v.ax} axles with single tyres and mudguards, a ribbed tipping body with a tailgate and a hoist cylinder.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.19, wd = W * 0.11, deck = Z0 + r * 1.75;
      for (let i = 0; i < v.ax; i++) { const y = -D * 0.28 - i * r * 2.3; for (const sx of [-1, 1]) { tyre(a, cx + sx * (W / 2 - wd / 2), y, r, wd); a.box(cx + sx * (W / 2 - wd / 2) - wd * 0.6, y - r * 1.1, Z0 + r * 1.9, cx + sx * (W / 2 - wd / 2) + wd * 0.6, y + r * 1.1, Z0 + r * 2.05); } a.xcyl(cx - W * 0.42, cx + W * 0.42, y, Z0 + r, r * 0.12, 8); }
      for (const sx of [-1, 1]) a.box(cx + sx * W * 0.34 - 60, -D * 0.84, deck - 100, cx + sx * W * 0.34 + 60, -D * 0.0 - 4, deck);
      a.box(cx - W * 0.34, -D * 0.84, deck - 60, cx + W * 0.34, -D * 0.02, deck - 20);
      drawbar(a, -D * 0.84, deck - 60, 0.3);
      dumpBody(a, cx - W * 0.46, cx + W * 0.46, -D * 0.82, -D * 0.0 - 4, deck + 30, deck + 10, Z1 - 10, 5, 50);
      a.box(cx - W * 0.46, -D * 0.0 - 30, deck + 10, cx + W * 0.46, -D * 0.0 - 4, Z1 - 60);
      hyd(a, [cx, -D * 0.78, deck - 20], [cx, -D * 0.74, deck + H * 0.3], 55);
      a.log('Added the drawbar with eye and jack, chassis, axles with tyres and mudguards, a ribbed tipping body, tailgate and hoist cylinder (plan and 3D).');
    }, vs: [['6 ton, 2 axles', 76, 200, 66, 0, { ax: 2 }], ['10 ton, 2 axles', 88, 232, 72, 0, { ax: 2 }], ['14 ton, 3 axles', 92, 280, 78, 0, { ax: 3 }], ['20 ton, 3 axles', 96, 312, 84, 0, { ax: 3 }]] }),
  fam({ cat: 'earthmoving/haulage', title: 'Generic hook-lift truck with skip',
    desc: (v) => `Hook-lift truck carrying a skip, ${v.label}: a forward cab, a chassis with a tilting subframe and rear rollers, a hook arm with a lift cylinder and a ribbed open skip with a hook bar and a rear door.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const { fz } = truckFront(a, { ax: v.ax, cl: 0.15, ch: 0.5 });
      const rz = fz + 100;
      for (const sx of [-1, 1]) a.box(cx + sx * W * 0.28 - 70, -D * 0.78, rz, cx + sx * W * 0.28 + 70, -D * 0.0 - 4, rz + 110);
      a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.03, rz + 170, 70, 10);
      const cz0 = rz + 130, cz1 = cz0 + v.ch * I, by0 = -D * 0.76, by1 = -D * 0.0 - 6, bw = W * 0.46;
      a.box(cx - bw, by0, cz0, cx + bw, by1, cz0 + 40);
      for (const sx of [-1, 1]) { a.box(cx + sx * bw - (sx > 0 ? 36 : 0), by0, cz0, cx + sx * bw + (sx < 0 ? 36 : 0), by1, cz1); for (let i = 0; i <= 5; i++) { const y = by0 + ((by1 - by0) * i) / 5; a.box(cx + sx * bw + (sx > 0 ? 0 : -24), y - 20, cz0, cx + sx * bw + (sx > 0 ? 24 : 0), y + 20, cz1 + 12); } }
      a.box(cx - bw, by0, cz0, cx + bw, by0 + 36, cz1 - (cz1 - cz0) * 0.15); a.box(cx - bw, by1 - 30, cz0, cx + bw, by1, cz1);
      a.box(cx - bw - 10, by0 - 8, cz1 - 30, cx + bw + 10, by1 + 4, cz1 + 14);
      a.xcyl(cx - bw * 0.5, cx + bw * 0.5, by0 - 40, cz0 + (cz1 - cz0) * 0.5, 30, 8);
      for (const sx of [-1, 1]) { a.tube([[cx + sx * W * 0.2, -D * 0.8, rz + 110], [cx + sx * W * 0.2, -D * 0.84, cz0 + (cz1 - cz0) * 0.5]], [34, 30], 8); hyd(a, [cx + sx * W * 0.2, -D * 0.66, rz + 60], [cx + sx * W * 0.2, -D * 0.78, rz + 340], 38); }
      a.line(cx, by0, cx, by1, 'EQUIP-DETAIL'); a.rect(cx - bw, by0, cx + bw, by1, 'EQUIP-DETAIL');
      a.log('Added the chassis, tyres, cab, subframe with rollers, hook arm with cylinders and an open ribbed skip with hook bar and door (plan and 3D).');
    }, vs: [['single axle, 8 yd3 skip', 90, 260, 96, 0, { ax: [0.82, 0.14], ch: 40 }], ['tandem axle, 12 yd3 skip', 96, 300, 98, 0, { ax: [0.84, 0.22, 0.1], ch: 46 }], ['tandem axle, 20 yd3 skip', 96, 340, 106, 0, { ax: [0.86, 0.22, 0.1], ch: 54 }], ['tri-axle, 30 yd3 skip', 100, 380, 112, 0, { ax: [0.88, 0.25, 0.14, 0.04], ch: 60 }]] }),
  fam({ cat: 'earthmoving/haulage', title: 'Generic bitumen distributor truck',
    desc: (v) => `Bitumen distributor truck, ${v.label}: a forward cab, an insulated horizontal tank with a manway, a burner flue stack, a rear spray bar with nozzles and a pump box, and a hand-spray hose reel on the side.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const { fz } = truckFront(a, { ax: v.ax, cl: 0.16, rr: 0.16 });
      const tr = m.min(W * 0.44, (Z1 - fz - 300) / 2), tz = fz + 140 + tr;
      a.ycyl(-D * 0.78, -D * 0.1, cx, tz, tr, 24); a.ell(cx, -D * 0.78, tz, tr, tr * 0.22, tr, 12, 6); a.ell(cx, -D * 0.1, tz, tr, tr * 0.22, tr, 12, 6);
      for (let i = 1; i <= 3; i++) { const y = -D * 0.78 + ((D * 0.68) * i) / 4; a.ycyl(y - 14, y + 14, cx, tz, tr + 10, 20); }
      a.rect(cx - tr, -D * 0.78, cx + tr, -D * 0.1, 'EQUIP-DETAIL');
      a.cyl(cx, -D * 0.5, tz + tr, tz + tr + 110, 130, 12);
      a.cyl(cx + tr * 0.6, -D * 0.1, tz - tr * 0.2, Z1 - 20, 55, 10); a.cyl(cx + tr * 0.6, -D * 0.1, Z1 - 60, Z1 - 20, 80, 10);
      a.box(cx - W * 0.46, -D * 0.09, fz - 50, cx + W * 0.46, -D * 0.04, fz + 40); for (let i = 0; i < 9; i++) a.box(cx - W * 0.42 + i * W * 0.105, -D * 0.06, fz - 100, cx - W * 0.42 + i * W * 0.105 + 28, -D * 0.04, fz - 50);
      a.box(cx - W * 0.2, -D * 0.04, fz + 40, cx + W * 0.2, 0, fz + 460);
      a.xcyl(cx + W * 0.3, cx + W * 0.42, -D * 0.6, fz + 380, 190, 18); a.xcyl(cx + W * 0.26, cx + W * 0.44, -D * 0.6, fz + 380, 60, 8);
      a.log('Added the chassis, tyres, cab, insulated tank with bands and a manway, a burner flue, a rear spray bar with nozzles, a pump box and a hose reel (plan and 3D).');
    }, vs: [['single axle, 1,000 gal', 88, 270, 100, 0, { ax: [0.84, 0.14] }], ['tandem axle, 2,000 gal', 96, 330, 108, 0, { ax: [0.86, 0.22, 0.1] }], ['tandem axle, 3,500 gal', 100, 374, 118, 0, { ax: [0.88, 0.22, 0.1] }]] }),
  fam({ cat: 'earthmoving/haulage', title: 'Generic roll-off skip container',
    desc: (v) => `Open-top roll-off skip, ${v.label}: a floor on two long skid rails with cross members, ribbed side walls with a top rail, a sloped front wall with a hook bar and a hinged rear door with latches.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const bz = Z0 + 130, t = 20;
      for (const sx of [-1, 1]) a.box(cx + sx * W * 0.38 - 55, YF, Z0, cx + sx * W * 0.38 + 55, -4, Z0 + 130);
      for (let i = 0; i < 7; i++) { const y = YF + 60 + ((D - 120) * i) / 6; a.box(cx - W * 0.4, y - 40, Z0 + 60, cx + W * 0.4, y + 40, bz + 10); }
      a.box(X0, YF, bz, X1, 0, bz + 30);
      for (const sx of [-1, 1]) a.box(cx + sx * W / 2 - (sx > 0 ? t : 0), YF + 60, bz, cx + sx * W / 2 + (sx < 0 ? t : 0), -30, Z1);
      prismX(a, [[YF, bz], [YF + 60, bz], [YF + (D * 0.07), Z1], [YF + 20, Z1]], X0 + t, X1 - t);
      a.box(X0 + t, -50, bz, X1 - t, -20, Z1 - 60);
      const nr = m.max(4, m.round(D / 520)); for (let i = 0; i <= nr; i++) { const y = YF + 120 + ((D - 220) * i) / nr; for (const x of [X0 - 18, X1]) a.box(x, y - 30, bz + 30, x + 18, y + 30, Z1 - 20); }
      a.box(X0 - 25, YF, Z1 - 40, X0 + t + 5, -20, Z1); a.box(X1 - t - 5, YF, Z1 - 40, X1 + 25, -20, Z1);
      a.xcyl(cx - W * 0.2, cx + W * 0.2, YF + 120, Z1 * 0.0 + bz + (Z1 - bz) * 0.72, 32, 8); for (const sx of [-1, 1]) a.box(cx + sx * W * 0.2 - 22, YF + 60, bz + (Z1 - bz) * 0.5, cx + sx * W * 0.2 + 22, YF + 125, bz + (Z1 - bz) * 0.76);
      for (const sx of [-1, 1]) { a.cyl(cx + sx * (W / 2 - 50), -22, bz + 80, Z1 - 80, 22, 6); a.xcyl(cx + sx * (W * 0.46) - 30, cx + sx * (W * 0.46) + 30, -10, bz + (Z1 - bz) * 0.5, 24, 6); }
      a.rect(X0 + t, YF, X1 - t, -20, 'EQUIP-DETAIL'); a.line(X0, -50, X1, -50, 'EQUIP-DETAIL');
      a.log('Added the skid rails, cross members, floor, ribbed side walls with a top rail, sloped front wall with a hook bar and the hinged rear door (plan and 3D).');
    }, vs: [['10 yd3, 12 ft long', 84, 144, 36, 0, {}], ['15 yd3, 14 ft long', 90, 168, 48, 0, {}], ['20 yd3, 16 ft long', 96, 192, 52, 0, {}], ['30 yd3, 20 ft long', 96, 240, 62, 0, {}], ['40 yd3, 22 ft long', 96, 264, 74, 0, {}]] }),
];

// ------------------------------------------------------------------------------------------------ compaction and paving
const COM = [
  fam({ cat: 'earthmoving/compaction', title: 'Generic landfill compactor',
    desc: (v) => `Landfill compactor, ${v.label}: four steel wheels with chevron cleats, articulated frames with a hitch, an engine hood, a cab with a ladder, a front push blade on arms and a rear counterweight.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const rD = H * 0.25, wD = W * 0.27, ay = [-D * 0.72, -D * 0.28], fz = Z0 + rD * 1.5;
      for (const y of ay) { for (const sx of [-1, 1]) drum(a, cx + sx * (W / 2 - wD / 2 - 20), y, rD, wD, 120, null, 14); a.xcyl(cx - W * 0.4, cx + W * 0.4, y, Z0 + rD, rD * 0.14, 10); }
      a.box(cx - W * 0.2, -D * 0.84, fz - 60, cx + W * 0.2, -D * 0.5, fz + H * 0.16);
      a.box(cx - W * 0.22, -D * 0.5, fz - 60, cx + W * 0.22, -D * 0.04, fz + H * 0.26);
      a.cyl(cx, -D * 0.5, fz - 100, fz + H * 0.1, 140, 12);
      a.box(cx - W * 0.2, -D * 0.12, fz + H * 0.26, cx + W * 0.2, -D * 0.02, fz + H * 0.34);
      cabin(a, cx - W * 0.2, cx + W * 0.2, -D * 0.78, -D * 0.6, fz + H * 0.16, Z1 - 40);
      ladder(a, cx - W * 0.24 - 360, -D * 0.74, 0, Z0 + rD * 0.6, fz + H * 0.16);
      a.cyl(cx + W * 0.12, -D * 0.46, fz + H * 0.26, fz + H * 0.4, 26, 8);
      const bw = W * 0.86; prismX(a, [[YF + 30, Z0 + H * 0.06], [YF + 150, Z0 + H * 0.06], [YF + 190, Z0 + H * 0.46], [YF + 90, Z0 + H * 0.5]], cx - bw / 2, cx + bw / 2);
      for (const sx of [-1, 1]) { a.tube([[cx + sx * W * 0.2, -D * 0.78, fz + 20], [cx + sx * W * 0.34, YF + 180, Z0 + H * 0.3]], [48, 40], 8); hyd(a, [cx + sx * W * 0.15, -D * 0.82, fz + H * 0.14], [cx + sx * W * 0.34, YF + 190, Z0 + H * 0.42], 40); }
      a.rect(cx - bw / 2, YF + 30, cx + bw / 2, YF + 190, 'EQUIP-DETAIL'); a.line(cx - W * 0.4, -D * 0.5, cx + W * 0.4, -D * 0.5, 'EQUIP-DETAIL');
      a.log('Added the four cleated steel wheels, articulated frames and hitch, hood, cab with a ladder, counterweight, push blade and arms with cylinders (plan and 3D).');
    }, vs: [['30 ton class, 3 m wide', 152, 330, 130, 0, {}], ['45 ton class, 3.4 m wide', 168, 360, 140, 0, {}], ['60 ton class, 3.7 m wide', 184, 396, 152, 0, {}]] }),
  fam({ cat: 'earthmoving/compaction', title: 'Generic slipform curb machine',
    desc: (v) => `Slipform curb machine, ${v.label}: four small tracks on swivel legs, a main frame, a feed hopper with an inclined conveyor, an engine hood, an operator platform with a rail and a side mold with vibrators.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const th = H * 0.3;
      for (const y of [[-D * 0.94, -D * 0.74], [-D * 0.3, -D * 0.1]]) for (const sx of [-1, 1]) { track(a, cx + sx * (W / 2 - W * 0.07), W * 0.1, y[0], y[1], th, Z0); a.box(cx + sx * (W / 2 - W * 0.07) - 40, (y[0] + y[1]) / 2 - 40, Z0 + th, cx + sx * (W / 2 - W * 0.07) + 40, (y[0] + y[1]) / 2 + 40, Z0 + H * 0.5); }
      a.box(cx - W * 0.42, -D * 0.9, Z0 + H * 0.5, cx + W * 0.42, -D * 0.06, Z0 + H * 0.6);
      prismX(a, [[-D * 0.98, Z0 + H * 0.7], [-D * 0.7, Z0 + H * 0.6], [-D * 0.7, Z0 + H * 0.92], [-D * 0.98, Z0 + H * 0.96]], cx - W * 0.28, cx + W * 0.28);
      a.tube([[cx, -D * 0.7, Z0 + H * 0.72], [cx + W * 0.2, -D * 0.5, Z0 + H * 0.74]], [W * 0.05, W * 0.05], 8);
      a.box(cx - W * 0.28, -D * 0.64, Z0 + H * 0.6, cx + W * 0.28, -D * 0.36, Z0 + H * 0.8); a.cyl(cx - W * 0.1, -D * 0.5, Z0 + H * 0.8, Z0 + H * 0.92, 22, 8);
      a.box(cx - W * 0.38, -D * 0.34, Z0 + H * 0.6, cx + W * 0.38, -D * 0.06, Z0 + H * 0.66); for (const sx of [-1, 1]) a.tube([[cx + sx * W * 0.36, -D * 0.1, Z0 + H * 0.66], [cx + sx * W * 0.36, -D * 0.1, Z1 - 20]], [10, 10], 5); a.xcyl(cx - W * 0.36, cx + W * 0.36, -D * 0.1, Z1 - 20, 10, 6);
      a.box(cx + W * 0.2, -D * 0.6, Z0 + H * 0.1, cx + W * 0.46, -D * 0.28, Z0 + H * 0.52); for (const y of [-D * 0.5, -D * 0.4]) a.cyl(cx + W * 0.33, y, Z0 + H * 0.52, Z0 + H * 0.66, 26, 8);
      a.rect(cx + W * 0.2, -D * 0.6, cx + W * 0.46, -D * 0.28, 'EQUIP-DETAIL'); a.line(cx, -D * 0.98, cx, -D * 0.06, 'EQUIP-DETAIL');
      a.log('Added the four tracked legs, frame, feed hopper with conveyor, engine hood, operator platform with rail and the side mold with vibrators (plan and 3D).');
    }, vs: [['curb and gutter mold, 8 ft frame', 96, 168, 76, 0, {}], ['barrier wall mold, 10 ft frame', 120, 192, 88, 0, {}], ['barrier wall mold, 12 ft frame', 144, 216, 98, 0, {}]] }),
  fam({ cat: 'earthmoving/compaction', title: 'Generic chip spreader',
    desc: (v) => `Self-propelled chip spreader, ${v.label}: four wheels, a cab, a large aggregate hopper with a sloped front, push rollers and a full-width spreader box with a gate across the front.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.17, wd = W * 0.09, zf = Z0 + r * 1.8;
      for (const y of [-D * 0.84, -D * 0.2]) for (const sx of [-1, 1]) tyre(a, cx + sx * (W / 2 - wd / 2 - 20), y, r, wd);
      for (const y of [-D * 0.84, -D * 0.2]) a.xcyl(cx - W * 0.46, cx + W * 0.46, y, Z0 + r, r * 0.12, 8);
      a.box(cx - W * 0.3, -D * 0.9, zf - 80, cx + W * 0.3, -D * 0.02, zf + 100);
      cabin(a, cx - W * 0.18, cx + W * 0.18, -D * 0.84, -D * 0.7, zf + 100, zf + H * 0.4);
      prismX(a, [[-D * 0.66, zf + 100], [-D * 0.04, zf + 100], [-D * 0.04, Z1 - 20], [-D * 0.66, Z1 - 160]], cx - W * 0.4, cx + W * 0.4);
      a.box(cx - W * 0.44, -D * 0.68, Z1 - 200, cx + W * 0.44, -D * 0.02, Z1 - 150);
      a.box(cx - W * 0.46, YF + 120, Z0 + H * 0.16, cx + W * 0.46, -D * 0.9, Z0 + H * 0.42);
      a.box(cx - W * 0.46, YF + 40, Z0 + H * 0.12, cx + W * 0.46, YF + 130, Z0 + H * 0.34);
      for (let i = 0; i < 12; i++) a.box(cx - W * 0.44 + i * (W * 0.88) / 12, YF + 20, Z0 + H * 0.06, cx - W * 0.44 + i * (W * 0.88) / 12 + W * 0.04, YF + 60, Z0 + H * 0.14);
      for (const sx of [-1, 1]) a.xcyl(cx + sx * W * 0.2 - W * 0.12, cx + sx * W * 0.2 + W * 0.12, YF + 200, Z0 + H * 0.2, H * 0.1, 12);
      a.rect(cx - W * 0.46, YF + 40, cx + W * 0.46, -D * 0.9, 'EQUIP-DETAIL'); a.rect(cx - W * 0.4, -D * 0.66, cx + W * 0.4, -D * 0.04, 'EQUIP-DETAIL');
      a.log('Added the four wheels, cab, aggregate hopper with a sloped front, push rollers and the spreader box with its gate (plan and 3D).');
    }, vs: [['8 ft spread', 118, 200, 96, 0, {}], ['12 ft spread', 160, 230, 104, 0, {}], ['16 ft spread', 204, 260, 112, 0, {}]] }),
  fam({ cat: 'earthmoving/compaction', title: 'Generic ride-on laser screed',
    desc: (v) => `Ride-on screed machine, ${v.label}: four small tyres, a frame with an engine hood and a seat, a telescoping boom with three nested sections, and a screed head with an auger, a vibrating beam and a laser mast.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.14, wd = W * 0.14, bz = Z0 + H * 0.5;
      for (const y of [-D * 0.22, -D * 0.04 - r]) for (const sx of [-1, 1]) tyre(a, cx + sx * (W / 2 - wd / 2 - 40), y, r, wd);
      a.box(cx - W * 0.34, -D * 0.34, Z0 + H * 0.2, cx + W * 0.34, -D * 0.02, Z0 + H * 0.46);
      a.box(cx - W * 0.28, -D * 0.28, Z0 + H * 0.46, cx + W * 0.28, -D * 0.1, Z0 + H * 0.62); a.cyl(cx + W * 0.18, -D * 0.14, Z0 + H * 0.62, Z0 + H * 0.74, 24, 8);
      a.box(cx - W * 0.12, -D * 0.2, Z0 + H * 0.46, cx + W * 0.12, -D * 0.12, Z0 + H * 0.58);
      a.box(cx - W * 0.2, -D * 0.34, Z0 + H * 0.46, cx - W * 0.04, -D * 0.28, Z0 + H * 0.8); a.box(cx - W * 0.2, -D * 0.34, Z0 + H * 0.46, cx - W * 0.04, -D * 0.4, Z0 + H * 0.52);
      const secs = [[-D * 0.34, -D * 0.5, 0.06], [-D * 0.5, -D * 0.68, 0.048], [-D * 0.68, -D * 0.86, 0.036]];
      for (const s of secs) a.tube([[cx, s[0], bz], [cx, s[1], bz]], [W * s[2], W * s[2]], 8);
      a.box(cx - W * 0.1, -D * 0.4, bz - 30, cx + W * 0.1, -D * 0.34, bz + 30);
      const hy0 = YF + 40, hy1 = -D * 0.86;
      a.box(cx - W * 0.46, hy0, Z0 + H * 0.22, cx + W * 0.46, hy1 + 60, Z0 + H * 0.42);
      a.tube([[cx, hy1, bz], [cx, hy1, Z0 + H * 0.4]], [W * 0.03, W * 0.03], 6);
      a.xcyl(cx - W * 0.44, cx + W * 0.44, hy0 + 40, Z0 + H * 0.18, H * 0.06, 12); a.box(cx - W * 0.46, hy0, Z0 + H * 0.06, cx + W * 0.46, hy0 + 60, Z0 + H * 0.12);
      a.tube([[cx + W * 0.4, hy0 + 120, Z0 + H * 0.42], [cx + W * 0.4, hy0 + 120, Z1 - 60]], [14, 14], 6); a.box(cx + W * 0.38 - 50, hy0 + 90, Z1 - 60, cx + W * 0.4 + 50, hy0 + 150, Z1);
      a.rect(cx - W * 0.46, hy0, cx + W * 0.46, hy1 + 60, 'EQUIP-DETAIL'); a.rect(cx - W * 0.34, -D * 0.34, cx + W * 0.34, -D * 0.02, 'EQUIP-DETAIL'); a.line(cx, -D * 0.34, cx, hy1, 'EQUIP-DETAIL');
      a.log('Added the four tyres, engine hood, seat, three-section boom, and the screed head with auger, vibrating beam and laser mast (plan and 3D).');
    }, vs: [['12 ft boom', 66, 160, 74, 0, {}], ['20 ft boom', 80, 230, 78, 0, {}], ['30 ft boom', 96, 330, 84, 0, {}]] }),
  fam({ cat: 'earthmoving/compaction', title: 'Generic dynamic compaction pounder',
    desc: (v) => `Dynamic compaction pounder, ${v.label}: a thick steel mass with a tapered, flat-faced base, an octagonal body with reinforcing ribs and a lifting lug with a pin hole at the top.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline(); const cy = -D / 2, R = W * 0.46;
      a.cone(cx, cy, Z0, Z0 + H * 0.16, R * 0.92, R, 8); a.cyl(cx, cy, Z0 + H * 0.16, Z0 + H * 0.74, R, 8); a.cone(cx, cy, Z0 + H * 0.74, Z0 + H * 0.86, R, R * 0.5, 8);
      for (let i = 0; i < 8; i++) { const g = (i / 8) * PI * 2 + PI / 8; a.box(cx + m.cos(g) * R - 20, cy + m.sin(g) * R - 20, Z0 + H * 0.18, cx + m.cos(g) * (R + 28) + 20, cy + m.sin(g) * (R + 28) + 20, Z0 + H * 0.7); }
      a.cyl(cx, cy, Z0 + H * 0.86, Z0 + H * 0.9, R * 0.5, 8);
      for (let i = 0; i < 8; i++) { const g = (i / 8) * PI * 2; a.prism([[cx + m.cos(g) * R * 0.5 - 30, cy + m.sin(g) * R * 0.5 - 30], [cx + m.cos(g) * R * 0.5 + 30, cy + m.sin(g) * R * 0.5 + 30], [cx + m.cos(g) * R * 0.2, cy + m.sin(g) * R * 0.2]], Z0 + H * 0.86, Z0 + H * 0.9 + 60); }
      for (let i = 0; i < 16; i++) { const g = (i / 16) * PI * 2; a.cyl(cx + m.cos(g) * R * 0.96, cy + m.sin(g) * R * 0.96, Z0 + H * 0.74, Z0 + H * 0.77, 18, 6); }
      for (let i = 0; i < 16; i++) { const g0 = (i / 16) * PI * 2, g1 = ((i + 1) / 16) * PI * 2, rr = R * 0.1; a.tube([[cx, cy + m.cos(g0) * rr, Z0 + H * 0.9 + m.sin(g0) * rr], [cx, cy + m.cos(g1) * rr, Z0 + H * 0.9 + m.sin(g1) * rr]], [20, 20], 6); }
      a.box(cx - R * 0.45, cy - 40, Z0 + H * 0.9, cx + R * 0.45, cy + 40, Z0 + H * 0.97); a.box(cx - R * 0.2, cy - 40, Z0 + H * 0.97, cx + R * 0.2, cy + 40, Z1);
      a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R * 0.5, 'EQUIP-DETAIL'); a.line(cx - R * 0.45, cy, cx + R * 0.45, cy, 'EQUIP-DETAIL');
      a.log('Added the tapered base, octagonal body with ribs, the upper cone and the lifting lug (plan and 3D).');
    }, vs: [['6 tonne', 48, 48, 44, 0, {}], ['10 tonne', 58, 58, 50, 0, {}], ['15 tonne', 66, 66, 58, 0, {}], ['20 tonne', 72, 72, 66, 0, {}]] }),
  fam({ cat: 'earthmoving/compaction', title: 'Generic trailer crack sealing melter',
    desc: (v) => `Trailer crack-sealing melter, ${v.label}: a drawbar with a hitch eye, two tyres, an insulated melter tank with a hinged lid, a burner housing with an exhaust stack, a control panel, a hose reel and a wand.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.2, wd = W * 0.14, deck = Z0 + r * 1.6;
      for (const sx of [-1, 1]) { tyre(a, cx + sx * (W / 2 - wd / 2), -D * 0.4, r, wd); a.box(cx + sx * (W / 2 - wd / 2) - wd * 0.6, -D * 0.4 - r * 1.1, Z0 + r * 1.8, cx + sx * (W / 2 - wd / 2) + wd * 0.6, -D * 0.4 + r * 1.1, Z0 + r * 1.95); }
      a.xcyl(cx - W * 0.4, cx + W * 0.4, -D * 0.4, Z0 + r, r * 0.12, 8);
      a.box(cx - W * 0.4, -D * 0.78, deck - 60, cx + W * 0.4, -D * 0.04, deck);
      drawbar(a, -D * 0.78, deck - 40, 0.2);
      a.box(cx - W * 0.34, -D * 0.74, deck, cx + W * 0.34, -D * 0.3, deck + H * 0.42); a.box(cx - W * 0.36, -D * 0.76, deck + H * 0.42, cx + W * 0.36, -D * 0.28, deck + H * 0.48);
      a.xcyl(cx - W * 0.3, cx + W * 0.3, -D * 0.75, deck + H * 0.48, 16, 8);
      a.box(cx - W * 0.36, -D * 0.28, deck, cx + W * 0.1, -D * 0.12, deck + H * 0.28); a.cyl(cx - W * 0.2, -D * 0.2, deck + H * 0.28, Z1 - 20, 22, 8);
      a.box(cx + W * 0.1, -D * 0.28, deck, cx + W * 0.4, -D * 0.1, deck + H * 0.36);
      a.xcyl(cx + W * 0.12, cx + W * 0.34, -D * 0.1 + 20, deck + H * 0.22, H * 0.1, 14); a.xcyl(cx + W * 0.08, cx + W * 0.38, -D * 0.1 + 20, deck + H * 0.22, 14, 6);
      a.tube([[cx + W * 0.3, -D * 0.06, deck + H * 0.1], [cx + W * 0.2, -D * 0.01, deck + H * 0.02]], [10, 10], 5);
      a.rect(cx - W * 0.34, -D * 0.74, cx + W * 0.34, -D * 0.3, 'EQUIP-DETAIL'); a.rect(cx - W * 0.4, -D * 0.78, cx + W * 0.4, -D * 0.04, 'EQUIP-DETAIL');
      a.log('Added the drawbar, tyres, chassis, insulated melter tank with a lid, burner housing with a stack, control box and a hose reel with a wand (plan and 3D).');
    }, vs: [['30 gal', 42, 94, 52, 0, {}], ['60 gal', 50, 112, 56, 0, {}], ['100 gal', 56, 128, 60, 0, {}], ['150 gal', 62, 144, 64, 0, {}]] }),
  fam({ cat: 'earthmoving/compaction', title: 'Generic towed pneumatic roller',
    desc: (v) => `Towed pneumatic tyred roller, ${v.label}: staggered front and rear rows of tyres on a frame, a ballast box on top, a drawbar with a hitch eye and a jack.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const r = H * 0.17, nf = m.floor(v.n / 2), nr = v.n - nf, ww = (W * 0.96) / nr, tw = ww * 0.9;
      for (let i = 0; i < nr; i++) tyre(a, X0 + W * 0.02 + ww * (i + 0.5), -D * 0.28, r, tw);
      for (let i = 0; i < nf; i++) tyre(a, X0 + W * 0.02 + ww * (i + 1), -D * 0.5, r, tw);
      a.xcyl(X0 + W * 0.02, X1 - W * 0.02, -D * 0.28, Z0 + r, r * 0.1, 8); a.xcyl(X0 + W * 0.02 + ww, X1 - W * 0.02 - ww, -D * 0.5, Z0 + r, r * 0.1, 8);
      const fz = Z0 + r * 1.9;
      a.box(X0 + W * 0.04, -D * 0.64, fz - 100, X1 - W * 0.04, -D * 0.1, fz + 60);
      a.box(X0 + W * 0.08, -D * 0.6, fz + 60, X1 - W * 0.08, -D * 0.14, Z1);
      for (let i = 1; i < 4; i++) a.line(X0 + W * 0.08, -D * 0.6 + i * D * 0.12, X1 - W * 0.08, -D * 0.6 + i * D * 0.12, 'EQUIP-DETAIL');
      drawbar(a, -D * 0.64, fz - 20, 0.26);
      a.log('Added the staggered tyre rows, frame, ballast box, drawbar with hitch eye and jack (plan and 3D).');
    }, vs: [['7 tyres, 6 ton ballast', 78, 120, 62, 0, { n: 7 }], ['9 tyres, 10 ton ballast', 98, 130, 64, 0, { n: 9 }], ['11 tyres, 14 ton ballast', 118, 140, 66, 0, { n: 11 }]] }),
];

// ------------------------------------------------------------------------------------------------ attachments
/** a pair of mounting ears with pin bores along the top back of an attachment */
function ears(a, zTop, y, sp, h = 200) {
  const { cx } = a;
  for (const sx of [-1, 1]) { a.box(cx + sx * sp - 18, y - 80, zTop - h, cx + sx * sp + 18, y + 80, zTop); a.xcyl(cx + sx * sp - 30, cx + sx * sp + 30, y, zTop - h * 0.5, h * 0.22, 10); }
}
const ATT = [
  fam({ cat: 'earthmoving/attachments', title: 'Generic tiltrotator',
    desc: (v) => `Tiltrotator, ${v.label}: a top bracket with two pin bores, a rotator housing, two tilt cylinders on a pivot frame and a lower coupler with two hook jaws.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline(); const cy = -D / 2;
      a.box(cx - W * 0.3, cy - D * 0.3, Z1 - H * 0.14, cx + W * 0.3, cy + D * 0.3, Z1);
      for (const sx of [-1, 1]) { a.box(cx + sx * W * 0.2 - 18, cy - D * 0.3, Z1 - H * 0.3, cx + sx * W * 0.2 + 18, cy + D * 0.3, Z1 - H * 0.14); a.xcyl(cx + sx * W * 0.2 - 30, cx + sx * W * 0.2 + 30, cy, Z1 - H * 0.22, H * 0.05, 10); }
      a.cyl(cx, cy, Z0 + H * 0.46, Z1 - H * 0.3, W * 0.28, 20); a.cyl(cx, cy, Z0 + H * 0.5, Z0 + H * 0.54, W * 0.34, 20);
      a.xcyl(cx - W * 0.34, cx + W * 0.34, cy, Z0 + H * 0.46, H * 0.04, 10);
      for (const sx of [-1, 1]) hyd(a, [cx + sx * W * 0.4, cy, Z0 + H * 0.62], [cx + sx * W * 0.34, cy, Z0 + H * 0.4], H * 0.05);
      a.box(cx - W * 0.42, cy - D * 0.36, Z0 + H * 0.12, cx + W * 0.42, cy + D * 0.36, Z0 + H * 0.4);
      for (const sy of [-1, 1]) a.prism([[cx - W * 0.3, cy + sy * D * 0.3], [cx + W * 0.3, cy + sy * D * 0.3], [cx + W * 0.3, cy + sy * D * 0.46], [cx - W * 0.3, cy + sy * D * 0.46]], Z0, Z0 + H * 0.16);
      for (let i = 0; i < 16; i++) { const g = (i / 16) * PI * 2; a.cyl(cx + m.cos(g) * W * 0.31, cy + m.sin(g) * W * 0.31, Z0 + H * 0.54, Z0 + H * 0.56, 14, 6); }
      for (const sy of [-1, 1]) { a.tube([[cx - W * 0.1, cy + sy * D * 0.2, Z0 + H * 0.4], [cx - W * 0.2, cy + sy * D * 0.28, Z0 + H * 0.7], [cx - W * 0.34, cy + sy * D * 0.28, Z1 - H * 0.2]], [10, 10, 10], 6); a.cyl(cx + sy * W * 0.2, cy + sy * D * 0.24, Z0 + H * 0.4, Z0 + H * 0.46, 22, 8); }
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(cx + sx * W * 0.34, cy + sy * D * 0.3, Z0 + H * 0.4, Z0 + H * 0.43, 18, 6);
      a.circ(cx, cy, W * 0.28, 'EQUIP-DETAIL'); a.rect(cx - W * 0.42, cy - D * 0.36, cx + W * 0.42, cy + D * 0.36, 'EQUIP-DETAIL');
      a.log('Added the top bracket with pin bores, the rotator housing, tilt cylinders, the pivot frame and the lower coupler jaws (plan and 3D).');
    }, vs: [['for 5 ton class excavators', 26, 22, 24, 0, {}], ['for 10 ton class excavators', 32, 26, 28, 0, {}], ['for 20 ton class excavators', 40, 32, 36, 0, {}], ['for 30 ton class excavators', 46, 38, 42, 0, {}]] }),
  fam({ cat: 'earthmoving/attachments', title: 'Generic concrete pulverizer jaw',
    desc: (v) => `Demolition pulverizer, ${v.label}: a rotating head with pin bores, a main body, a fixed lower jaw with teeth, a moving upper jaw with teeth and a closing cylinder.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      a.box(cx - W * 0.4, -D * 0.34, Z1 - H * 0.16, cx + W * 0.4, -D * 0.04, Z1); for (const sx of [-1, 1]) a.xcyl(cx + sx * W * 0.25 - 30, cx + sx * W * 0.25 + 30, -D * 0.18, Z1 - H * 0.08, H * 0.04, 10);
      a.cyl(cx, -D * 0.19, Z1 - H * 0.3, Z1 - H * 0.16, W * 0.3, 16);
      a.box(cx - W * 0.46, -D * 0.4, Z0 + H * 0.28, cx + W * 0.46, -D * 0.02, Z1 - H * 0.3);
      prismX(a, [[-D * 0.02, Z0 + H * 0.28], [-D * 0.02, Z0 + H * 0.1], [YF + 20, Z0 + H * 0.16], [YF + 20, Z0 + H * 0.26]], cx - W * 0.3, cx + W * 0.3);
      for (let i = 0; i < 4; i++) a.prism([[cx - W * 0.28, -D * 0.1 - i * D * 0.2], [cx + W * 0.28, -D * 0.1 - i * D * 0.2], [cx + W * 0.28, -D * 0.2 - i * D * 0.2], [cx - W * 0.28, -D * 0.2 - i * D * 0.2]], Z0 + H * 0.26, Z0 + H * 0.34);
      prismX(a, [[-D * 0.34, Z0 + H * 0.68], [-D * 0.08, Z0 + H * 0.78], [YF + 20, Z0 + H * 0.4], [YF + 20, Z0 + H * 0.5], [-D * 0.28, Z0 + H * 0.82]], cx - W * 0.3, cx + W * 0.3);
      for (let i = 0; i < 3; i++) { const yc = -D * (0.4 + i * 0.2), zu = Z0 + H * 0.4 + ((yc + D) / (D * 0.66)) * H * 0.28; a.prism([[cx - W * 0.28, yc - D * 0.05], [cx + W * 0.28, yc - D * 0.05], [cx + W * 0.28, yc + D * 0.05], [cx - W * 0.28, yc + D * 0.05]], zu - H * 0.09, zu); }
      hyd(a, [cx, -D * 0.08, Z0 + H * 0.82], [cx, -D * 0.36, Z0 + H * 0.66], W * 0.06);
      for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) a.box(cx + sx * W * 0.46 - (sx > 0 ? 0 : 20), -D * 0.38 + i * D * 0.07, Z0 + H * 0.3, cx + sx * W * 0.46 + (sx > 0 ? 20 : 0), -D * 0.35 + i * D * 0.07, Z1 - H * 0.32);
      for (const sx of [-1, 1]) { a.cyl(cx + sx * W * 0.3, -D * 0.08, Z0 + H * 0.78, Z0 + H * 0.84, 26, 8); a.xcyl(cx + sx * W * 0.27, cx + sx * W * 0.34, -D * 0.36, Z0 + H * 0.66, 28, 8); }
      for (let i = 0; i < 4; i++) a.cyl(cx + (i - 1.5) * W * 0.18, -D * 0.2, Z0 + H * 0.1, Z0 + H * 0.12, 16, 6);
      a.line(cx, -D * 0.02, cx, YF, 'EQUIP-DETAIL'); a.rect(cx - W * 0.46, -D * 0.4, cx + W * 0.46, -D * 0.02, 'EQUIP-DETAIL');
      a.log('Added the head with pin bores, the body, fixed and moving jaws with teeth and the closing cylinder (plan and 3D).');
    }, vs: [['for 8 ton class excavators', 18, 52, 42, 0, {}], ['for 14 ton class excavators', 22, 66, 54, 0, {}], ['for 25 ton class excavators', 28, 84, 68, 0, {}], ['for 40 ton class excavators', 34, 104, 82, 0, {}]] }),
  fam({ cat: 'earthmoving/attachments', title: 'Generic clamshell grab bucket',
    desc: (v) => `Clamshell grab, ${v.label}: a top head with pin bores, a vertical closing cylinder, two link arms, two rounded shells meeting along a toothed lip and a hinge pin.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline(); const cy = -D / 2;
      a.box(cx - W * 0.2, cy - D * 0.16, Z1 - H * 0.14, cx + W * 0.2, cy + D * 0.16, Z1);
      for (const sy of [-1, 1]) { a.box(cx - 18, cy + sy * D * 0.14 - 15, Z1 - H * 0.3, cx + 18, cy + sy * D * 0.14 + 15, Z1 - H * 0.14); }
      a.xcyl(cx - W * 0.1, cx + W * 0.1, cy, Z1 - H * 0.06, H * 0.04, 10);
      a.tube([[cx, cy, Z1 - H * 0.14], [cx, cy, Z0 + H * 0.58]], [H * 0.05, H * 0.04], 8);
      for (const sy of [-1, 1]) { a.tube([[cx, cy + sy * D * 0.06, Z0 + H * 0.58], [cx, cy + sy * D * 0.3, Z0 + H * 0.5]], [H * 0.025, H * 0.025], 6); a.ell(cx, cy + sy * D * 0.24, Z0 + H * 0.3, W * 0.46, D * 0.24, H * 0.3, 16, 8); }
      for (const sy of [-1, 1]) a.box(cx - W * 0.46, cy + sy * D * 0.46 - 14, Z0 + H * 0.04, cx + W * 0.46, cy + sy * D * 0.46 + 14, Z0 + H * 0.3);
      const nt = m.max(3, m.round(W / 420)); for (let i = 0; i < nt; i++) { const x = cx - W * 0.4 + (W * 0.8 * (i + 0.5)) / nt; a.prism([[x - 30, cy - 20], [x + 30, cy - 20], [x + 30, cy + 20], [x - 30, cy + 20]], Z0, Z0 + 80); }
      a.xcyl(cx - W * 0.3, cx + W * 0.3, cy, Z0 + H * 0.55, 14, 6);
      a.line(cx - W * 0.46, cy, cx + W * 0.46, cy, 'EQUIP-DETAIL'); a.rect(cx - W * 0.46, YF, cx + W * 0.46, 0, 'EQUIP');
      a.log('Added the head with pin bores, closing cylinder, link arms, two rounded shells with a toothed lip and the hinge pin (plan and 3D).');
    }, vs: [['24 in wide, 0.3 yd3 class', 24, 36, 40, 0, {}], ['36 in wide, 0.6 yd3 class', 36, 48, 52, 0, {}], ['48 in wide, 1.2 yd3 class', 48, 62, 66, 0, {}], ['60 in wide, 2.2 yd3 class', 60, 78, 82, 0, {}]] }),
  fam({ cat: 'earthmoving/attachments', title: 'Generic skeleton screening bucket',
    desc: (v) => `Skeleton bucket, ${v.label}: two solid side plates, a curved set of parallel round rods in place of a solid shell, a cross brace at the back, a cutting edge with teeth and mounting ears with pin bores.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      const bh = H * 0.7, yl = YF + 40, bd = D * 0.88;
      for (const sx of [-1, 1]) prismX(a, [[yl, Z0 + 12], [yl + bd * 0.9, Z0 + bh * 0.1], [yl + bd, Z0 + bh], [yl + bd * 0.12, Z0 + bh * 0.7]], sx < 0 ? X0 : X1 - 22, sx < 0 ? X0 + 22 : X1);
      const n = m.max(4, m.floor((W - 80) / (v.gap * I + 28)));
      for (let i = 0; i < n; i++) { const x = X0 + 40 + ((W - 80) * i) / (n - 1); a.tube([[x, yl + 6, Z0 + 18], [x, yl + bd * 0.5, Z0 + 14], [x, yl + bd * 0.95, Z0 + bh * 0.55], [x, yl + bd * 0.96, Z0 + bh * 0.92]], [13, 13, 13, 13], 5); a.line(x, yl, x, yl + bd, 'EQUIP-DETAIL'); }
      a.box(X0, yl + bd * 0.9, Z0 + bh * 0.7, X1, yl + bd, Z0 + bh * 0.8); a.box(X0, yl - 10, Z0, X1, yl + 20, Z0 + 30);
      const nt = m.max(3, m.round(W / 380)); for (let i = 0; i < nt; i++) { const x = X0 + (W * (i + 0.5)) / nt; a.prism([[x - 36, yl - 60], [x + 36, yl - 60], [x + 56, yl + 20], [x - 56, yl + 20]], Z0 - 4, Z0 + 70); }
      ears(a, Z0 + bh + H * 0.28, yl + bd * 0.9, W * 0.25, H * 0.28);
      a.rect(X0, yl - 10, X1, yl + bd, 'EQUIP');
      a.log('Added the side plates, curved rods, cross brace, cutting edge with teeth and the mounting ears with pin bores (plan and 3D).');
    }, vs: [['30 in wide, 1.5 in rod gaps', 30, 34, 36, 0, { gap: 1.5 }], ['40 in wide, 2 in rod gaps', 40, 40, 42, 0, { gap: 2 }], ['54 in wide, 2.5 in rod gaps', 54, 48, 48, 0, { gap: 2.5 }], ['72 in wide, 3 in rod gaps', 72, 58, 56, 0, { gap: 3 }]] }),
  fam({ cat: 'earthmoving/attachments', title: 'Generic root rake',
    desc: (v) => `Root rake, ${v.label}: a toolbar with ${v.n} curved tines with tips, a rear brush guard of tubes and mounting ears with pin bores.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline();
      a.box(X0 + 20, -D * 0.34, Z0 + H * 0.5, X1 - 20, -D * 0.2, Z0 + H * 0.66);
      for (let i = 0; i < v.n; i++) { const x = X0 + 60 + ((W - 120) * i) / (v.n - 1); a.tube([[x, -D * 0.27, Z0 + H * 0.58], [x, -D * 0.6, Z0 + H * 0.4], [x, YF + 100, Z0 + H * 0.12], [x, YF + 10, Z0 + 4]], [40, 36, 26, 8], 10); a.cone(x, YF + 10, Z0 + 4, Z0 + 70, 8, 30, 8); a.cyl(x, -D * 0.27, Z0 + H * 0.66, Z0 + H * 0.69, 24, 8); a.line(x, -D * 0.27, x, YF + 10, 'EQUIP-DETAIL'); }
      for (const z of [0.78, 0.88]) a.tube([[X0 + 40, -D * 0.12, Z0 + H * z], [X1 - 40, -D * 0.12, Z0 + H * z]], [16, 16], 6);
      for (const sx of [-1, 1]) for (const f of [0.15, 0.4]) a.tube([[cx + sx * W * f, -D * 0.12, Z0 + H * 0.66], [cx + sx * W * f, -D * 0.12, Z0 + H * 0.88]], [14, 14], 5);
      a.box(X0 + 20, -D * 0.2, Z0 + H * 0.5, X1 - 20, -D * 0.08, Z0 + H * 0.84);
      ears(a, Z1, -D * 0.1, W * 0.2, H * 0.4);
      a.rect(X0 + 20, -D * 0.34, X1 - 20, -D * 0.2, 'EQUIP-DETAIL');
      a.log('Added the toolbar, curved tines with tips, the brush guard and the mounting ears with pin bores (plan and 3D).');
    }, vs: [['60 in wide, 5 tines', 60, 52, 44, 0, { n: 5 }], ['84 in wide, 7 tines', 84, 58, 48, 0, { n: 7 }], ['108 in wide, 9 tines', 108, 64, 52, 0, { n: 9 }]] }),
  fam({ cat: 'earthmoving/attachments', title: 'Generic lifting magnet, scrap handling',
    desc: (v) => `Round lifting magnet, ${v.label}: a steel housing with an outer pole ring, a coil cover, four lifting chains to a top ring and a cable box.`,
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a; a.outline(); const cy = -D / 2, R = W * 0.46, mh = H * 0.34;
      a.cyl(cx, cy, Z0, Z0 + mh, R, 28); a.cyl(cx, cy, Z0 + mh, Z0 + mh + 30, R * 0.92, 28); a.cyl(cx, cy, Z0, Z0 + 20, R * 1.0, 28);
      a.cyl(cx, cy, Z0 + mh + 30, Z0 + mh + H * 0.06, R * 0.5, 20);
      for (let i = 0; i < 4; i++) { const g = (i / 4) * PI * 2 + PI / 4; a.tube([[cx + m.cos(g) * R * 0.78, cy + m.sin(g) * R * 0.78, Z0 + mh + 30], [cx, cy, Z1 - H * 0.06]], [16, 14], 5); a.box(cx + m.cos(g) * R * 0.78 - 25, cy + m.sin(g) * R * 0.78 - 25, Z0 + mh, cx + m.cos(g) * R * 0.78 + 25, cy + m.sin(g) * R * 0.78 + 25, Z0 + mh + 30); }
      a.xcyl(cx - R * 0.16, cx + R * 0.16, cy, Z1 - H * 0.04, H * 0.06, 12); a.box(cx + R * 0.6, cy - 50, Z0 + mh * 0.3, cx + R * 0.92, cy + 50, Z0 + mh * 0.8);
      a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R * 0.7, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.4, 'EQUIP-DETAIL');
      a.log('Added the housing with its pole ring, the coil cover, four chains to a top ring and the cable box (plan and 3D).');
    }, vs: [['30 in diameter', 30, 30, 36, 0, {}], ['40 in diameter', 40, 40, 44, 0, {}], ['50 in diameter', 50, 50, 52, 0, {}], ['60 in diameter', 60, 60, 60, 0, {}]] }),
];

export default [...EXC, ...LOD, ...HAU, ...COM, ...ATT];
