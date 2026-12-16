/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, interior design: tripod and ring lighting, wall hangings and drapes, mats and runners, globes, baskets, desk sets and jars, applied mouldings, fluted cladding, glass block and linear fireplaces. Original geometry; generic decor pieces by type and size. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = Math.PI, TAU = 2 * PI;
const ccw = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s < 0 ? p.slice().reverse() : p; };
const prismXY = (a, poly, z0, z1) => a.prism(ccw(poly), z0, z1);
function prismX(a, poly, x0, x1) {
  let s = 0; for (let i = 0; i < poly.length; i++) { const q = poly[(i + 1) % poly.length]; s += poly[i][0] * q[1] - q[0] * poly[i][1]; }
  if (s < 0) poly = poly.slice().reverse();
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** a turned (lathe) body: samples [dz, r] above z0 */
function lathe(a, cx, cy, z0, prof, seg = 20) { a.tube(prof.map(([dz]) => [cx, cy, z0 + dz]), prof.map(([, r]) => r), seg); }
/** a closed loop tube round a circle or ellipse in the horizontal plane */
function hoop(a, cx, cy, z, rx, ry, t, seg = 24, tseg = 6) { const p = []; for (let k = 0; k <= seg; k++) { const th = (k / seg) * TAU; p.push([cx + rx * m.cos(th), cy + ry * m.sin(th), z]); } a.tube(p, p.map(() => t), tseg); }
const flame = (a, x, y, z) => { a.ell(x, y, z, 6, 6, 14, 8, 6); };
const rnd = (i) => { const s = m.sin(i * 12.9898 + 4.1) * 43758.5453; return s - m.floor(s); };
/** an ellipse slab (convex) */
const ellSlab = (a, cx, cy, rx, ry, z0, z1, n = 24) => { const p = []; for (let k = 0; k < n; k++) { const th = (k / n) * TAU; p.push([cx + rx * m.cos(th), cy + ry * m.sin(th)]); } prismXY(a, p, z0, z1); };

// ================================================================================== LIGHTING
function tripod(a, v) {
  const { cx, cy, Z0, Z1, W, D } = a, R = m.min(W, D) / 2 - 8, H = a.H, hubZ = Z0 + H * v.hub;
  const sr = v.sr * IN, srt = (v.srt || v.sr) * IN, sh = v.sh * IN, sBot = Z1 - sh - 16, sTop = Z1 - 16;
  const foot = (k) => { const th = PI / 2 + (k * TAU) / 3; return [cx + R * m.cos(th), cy + R * m.sin(th)]; };
  const top = (k) => { const th = PI / 2 + (k * TAU) / 3; return [cx + 24 * m.cos(th), cy + 24 * m.sin(th)]; };
  for (let k = 0; k < 3; k++) {
    const [fx, fy] = foot(k), [tx, ty] = top(k);
    a.tube([[fx, fy, Z0 + 10], [(fx + tx) / 2, (fy + ty) / 2, (Z0 + hubZ) / 2], [tx, ty, hubZ]], [9, 10.5, 13], 8);
    a.cyl(fx, fy, Z0, Z0 + 12, 12, 10);
  }
  const at = (f) => [0, 1, 2].map((k) => { const [fx, fy] = foot(k), [tx, ty] = top(k); return [fx + (tx - fx) * f, fy + (ty - fy) * f, Z0 + 10 + (hubZ - Z0 - 10) * f]; });
  const br = at(0.42); a.tube([br[0], br[1], br[2], br[0]], [5, 5, 5, 5], 6);
  if (v.shelf) { const f = 0.3, rr = R + (24 - R) * f - 18; a.cyl(cx, cy, Z0 + 10 + (hubZ - Z0 - 10) * f, Z0 + 22 + (hubZ - Z0 - 10) * f, rr, 24); }
  a.cyl(cx, cy, hubZ - 20, hubZ + 22, 32, 18); a.cone(cx, cy, hubZ + 22, hubZ + 50, 32, 10, 14);
  a.tube([[cx, cy, hubZ + 40], [cx, cy, sBot + 40]], [8, 8], 8);
  a.cyl(cx, cy, sBot, sBot + 20, 20, 12);
  const prof = []; for (let k = 0; k <= 8; k++) { const t = k / 8; prof.push([sBot - Z0 + sh * t, (sr + (srt - sr) * t) * (v.empire ? 1 + 0.07 * m.sin(PI * t) : 1)]); }
  lathe(a, cx, cy, Z0, prof.map(([z, r]) => [z, r]), 28);
  hoop(a, cx, cy, sBot, sr + 3, sr + 3, 3, 28, 4); hoop(a, cx, cy, sTop, srt + 3, srt + 3, 3, 28, 4);
  if (v.pleat) for (let k = 0; k < 24; k++) { const th = (k / 24) * TAU; a.tube([[cx + (sr + 2) * m.cos(th), cy + (sr + 2) * m.sin(th), sBot], [cx + (srt + 2) * m.cos(th), cy + (srt + 2) * m.sin(th), sTop]], [2, 2], 4); }
  a.cyl(cx, cy, sTop, sTop + 6, 10, 10); a.ell(cx, cy, Z1 - 6, 9, 9, 9, 10, 6);
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, m.max(sr, srt), 'EQUIP'); for (let k = 0; k < 3; k++) { const [fx, fy] = foot(k); a.line(cx, cy, fx, fy); a.circ(fx, fy, 12, 'EQUIP-DETAIL'); }
  a.log('Added three tapered splayed legs with foot caps, a cross brace' + (v.shelf ? ', a round shelf' : '') + ', a hub, a stem and a ' + (v.srt && v.srt !== v.sr ? 'conical' : 'drum') + ' shade with rim rings and a finial (plan and 3D).');
}
function flush(a, v) {
  const { cx, cy, Z1, W } = a, R = W / 2 - 4, h = a.H, zb = Z1 - h;
  if (v.kind === 'drum') {
    a.cyl(cx, cy, Z1 - 12, Z1, R, 30); a.cyl(cx, cy, zb + 16, Z1 - 12, R - 12, 30); a.cyl(cx, cy, zb, zb + 16, R - 20, 30);
    hoop(a, cx, cy, zb + 18, R - 11, R - 11, 3.5, 30, 5);
    if (v.rib) for (let k = 0; k < 24; k++) { const th = (k / 24) * TAU; a.tube([[cx + (R - 11) * m.cos(th), cy + (R - 11) * m.sin(th), zb + 20], [cx + (R - 11) * m.cos(th), cy + (R - 11) * m.sin(th), Z1 - 14]], [3, 3], 4); }
    for (let k = 0; k < 4; k++) { const th = (k / 4) * TAU + PI / 4; a.ell(cx + (R - 30) * m.cos(th), cy + (R - 30) * m.sin(th), zb - 2, 7, 7, 6, 8, 5); }
  } else if (v.kind === 'dome') {
    const prof = []; for (let k = 0; k <= 14; k++) { const ph = (k / 14) * PI / 2, t = 1 - m.cos(ph); prof.push([h * t, m.max(4, (R - 8) * m.sin(ph))]); }
    lathe(a, cx, cy, zb, prof, 30); a.cyl(cx, cy, Z1 - 14, Z1, R, 30); hoop(a, cx, cy, Z1 - 16, R - 6, R - 6, 4, 30, 5);
    for (const t of [0.3, 0.55, 0.8]) { const r = (R - 8) * m.sqrt(1 - m.pow(1 - t, 2)) + 2; hoop(a, cx, cy, zb + h * t, r, r, 2, 28, 4); }
    for (let k = 0; k < 3; k++) { const th = (k / 3) * TAU + PI / 2; a.ell(cx + (R - 6) * m.cos(th), cy + (R - 6) * m.sin(th), Z1 - 22, 8, 8, 8, 8, 5); }
    a.ell(cx, cy, zb + 3, 9, 9, 7, 10, 6);
  } else {
    const bz0 = zb, bz1 = Z1 - h * 0.3, rb = R - 4;
    a.cyl(cx, cy, Z1 - 12, Z1, 56, 20); a.cyl(cx, cy, Z1 - h * 0.3 - 10, Z1 - 12, 11, 10);
    const prof = [[0, 14], [bz1 - bz0 - 4, rb * 0.5], [(bz1 - bz0) * 0.4, rb * 0.7]]; prof.length = 0;
    for (let k = 0; k <= 12; k++) { const ph = (k / 12) * PI / 2, t = 1 - m.cos(ph); prof.push([(bz1 - bz0) * t, 8 + (rb - 8) * m.sin(ph)]); }
    lathe(a, cx, cy, bz0, prof, 30); hoop(a, cx, cy, bz1, rb + 2, rb + 2, 6, 30, 6); a.cyl(cx, cy, bz1 - 6, bz1 + 4, rb - 16, 28);
    for (let k = 0; k < 3; k++) { const th = (k / 3) * TAU + PI / 6; a.tube([[cx + 50 * m.cos(th), cy + 50 * m.sin(th), Z1 - 8], [cx + (rb + 2) * m.cos(th), cy + (rb + 2) * m.sin(th), bz1 + 2]], [3.5, 3.5], 6); }
    a.cone(cx, cy, bz0 - 14, bz0 + 2, 3, 12, 8);
  }
  a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R - 12, 'EQUIP-DETAIL'); a.circ(cx, cy, 10, 'EQUIP-DETAIL');
  a.log('Added the ceiling plate and ' + (v.kind === 'drum' ? 'a drum shade with a diffuser, trim ring' + (v.rib ? ', ribs' : '') + ' and screw caps' : v.kind === 'dome' ? 'a glass dome drawn as a lathe form with cut bands, rim ring and finials' : 'a short stem, three chains and a bowl shade with a rim ring') + ' (plan and 3D).');
}
function wheelChandelier(a, v) {
  const { cx, cy, Z0, Z1, W } = a, R = W / 2 - 26, ringZ = Z0 + 230, n = v.n;
  a.cyl(cx, cy, Z1 - 24, Z1, 64, 18); a.circ(cx, cy, 64, 'EQUIP-DETAIL');
  hoop(a, cx, cy, ringZ, R, R, 9, 40, 6); a.circ(cx, cy, R, 'EQUIP');
  if (v.inner) { hoop(a, cx, cy, ringZ + 4, R * 0.5, R * 0.5, 7, 32, 6); a.circ(cx, cy, R * 0.5, 'EQUIP-DETAIL'); }
  a.ell(cx, cy, ringZ - 6, 34, 34, 30, 14, 8);
  for (let k = 0; k < v.spokes; k++) { const th = (k / v.spokes) * TAU + PI / 4; a.tube([[cx, cy, ringZ - 4], [cx + R * m.cos(th), cy + R * m.sin(th), ringZ - 2]], [8, 7], 6); a.line(cx, cy, cx + R * m.cos(th), cy + R * m.sin(th)); }
  a.tube([[cx, cy, ringZ - 20], [cx, cy, Z0 + 90], [cx, cy, Z0 + 14]], [12, 18, 3], 10); a.ell(cx, cy, Z0 + 70, 16, 16, 26, 10, 6);
  for (let k = 0; k < 4; k++) {
    const th = (k / 4) * TAU + PI / 4, px = cx + R * m.cos(th), py = cy + R * m.sin(th), tx = cx + 14 * m.cos(th), ty = cy + 14 * m.sin(th), tz = Z1 - 26;
    a.tube([[px, py, ringZ], [tx, ty, tz]], [4, 4], 5);
    const L = m.hypot(tz - ringZ, R - 14), nl = m.floor(L / 55);
    for (let j = 1; j < nl; j++) { const f = j / nl; a.ell(px + (tx - px) * f, py + (ty - py) * f, ringZ + (tz - ringZ) * f, 9, 5, 14, 8, 5); }
  }
  const cand = (x, y, z) => { a.cyl(x, y, z, z + 8, 22, 12); a.cyl(x, y, z + 8, z + 18, 17, 12); a.cyl(x, y, z + 18, z + 92, 11, 10); flame(a, x, y, z + 106); a.circ(x, y, 11, 'EQUIP-DETAIL'); };
  for (let k = 0; k < n; k++) { const th = (k / n) * TAU; cand(cx + R * m.cos(th), cy + R * m.sin(th), ringZ + 9); }
  if (v.inner) for (let k = 0; k < n / 2; k++) { const th = ((k + 0.5) / (n / 2)) * TAU; cand(cx + R * 0.5 * m.cos(th), cy + R * 0.5 * m.sin(th), ringZ + 11); }
  a.log('Added the canopy, four chains with links, a banded iron ring' + (v.inner ? ' and an inner ring' : '') + ', spokes, a hub with a drop finial and ' + n + (v.inner ? ' + ' + n / 2 : '') + ' candle cups with candles and flames (plan and 3D).');
}
function halo(a, v) {
  const { cx, cy, Z0, Z1, W } = a;
  a.cyl(cx, cy, Z1 - 24, Z1, 70, 20); a.box(cx - 40, cy - 22, Z1 - 44, cx + 40, cy + 22, Z1 - 24); a.circ(cx, cy, 70, 'EQUIP-DETAIL');
  for (const r of v.rings) {
    const R = r.r * IN, z = Z1 - r.drop * IN;
    hoop(a, cx, cy, z, R, R, v.t, 40, 8); hoop(a, cx, cy, z - v.t * 0.5, R, R, v.t * 0.7, 40, 6); a.circ(cx, cy, R, r.r === v.rings[0].r ? 'EQUIP' : 'EQUIP-DETAIL');
    for (let k = 0; k < 3; k++) { const th = PI / 2 + (k / 3) * TAU; a.tube([[cx + 40 * m.cos(th), cy + 40 * m.sin(th), Z1 - 24], [cx + R * m.cos(th), cy + R * m.sin(th), z + v.t]], [2.2, 2.2], 4); a.cyl(cx + R * m.cos(th), cy + R * m.sin(th), z - 6, z + 6, 8, 8); }
  }
  for (let i = 0; i + 1 < v.rings.length; i++) { const A = v.rings[i], B = v.rings[i + 1]; a.tube([[cx + A.r * IN, cy, Z1 - A.drop * IN], [cx + B.r * IN, cy, Z1 - B.drop * IN]], [3, 3], 4); a.tube([[cx - A.r * IN, cy, Z1 - A.drop * IN], [cx - B.r * IN, cy, Z1 - B.drop * IN]], [3, 3], 4); }
  a.log('Added the ceiling plate with a driver box, ' + v.rings.length + ' LED ring' + (v.rings.length > 1 ? 's' : '') + ' with a diffuser band and three thin cords each' + (v.rings.length > 1 ? ', plus links between the rings' : '') + ' (plan and 3D).');
}

// ================================================================================== SOFT
function macrame(a, v) {
  const { X0, X1, Z0, Z1, cx, W, H } = a, d = 16, top = Z1 - (v.ring ? 20 + v.ring * IN * 1.6 : 24), n = m.max(8, m.round((W - 80) / (v.sp * IN)));
  if (v.ring) {
    const rr = v.ring * IN; const p = []; for (let k = 0; k <= 36; k++) { const th = (k / 36) * TAU; p.push([cx + rr * m.cos(th), -d, Z1 - 12 - rr + rr * m.sin(th)]); } a.tube(p, p.map(() => 7), 6);
    a.ycyl(-8, 0, cx, Z1 - 6, 6, 8);
  } else {
    a.xcyl(X0 + 14, X1 - 14, -d, top, 10, 10); a.ell(X0 + 14, -d, top, 12, 12, 12, 8, 6); a.ell(X1 - 14, -d, top, 12, 12, 12, 8, 6);
    a.tube([[X0 + 24, -d, top], [cx, -8, Z1 - 3]], [2.5, 2.5], 4); a.tube([[X1 - 24, -d, top], [cx, -8, Z1 - 3]], [2.5, 2.5], 4); a.ycyl(-8, 0, cx, Z1 - 3, 5, 8);
  }
  const x0 = X0 + 40, x1 = X1 - 40, mid = (n - 1) / 2;
  const zEnd = (i) => (v.taper ? Z0 + 8 + (m.abs(i - mid) / mid) * H * 0.5 * 1.0 + rnd(i) * 14 : Z0 + 8 + rnd(i) * 40);
  const sx = (i) => x0 + ((x1 - x0) * i) / (n - 1);
  const zs = (i) => { if (!v.ring) return top - 4; const rr = v.ring * IN, dx = m.min(rr * 0.96, m.abs(sx(i) - cx)); return Z1 - 12 - rr - m.sqrt(rr * rr - dx * dx); };
  for (let i = 0; i < n; i++) {
    const xs = sx(i), z0 = zs(i), z1 = zEnd(i), tp = [];
    for (let k = 0; k <= 4; k++) { const f = k / 4; tp.push([xs + (v.taper ? (cx - xs) * 0.0 : 0) + 2 * m.sin(i + k), -d - 4 * m.sin(i * 1.3 + k * 0.9) - 2, z0 + (z1 - z0) * f]); }
    a.tube(tp, tp.map(() => 2.6), 4);
  }
  const rowsTop = (v.ring ? top : top) - 60, gap = ((v.rows > 1 ? (H * 0.46) / (v.rows - 1) : 0));
  for (let r = 0; r < v.rows; r++) {
    const z = rowsTop - r * gap - (v.ring ? 20 : 0), off = (r % 2) * 2;
    for (let g = off; g + 3 < n; g += 4) { const xa = sx(g), xb = sx(g + 3); if (v.taper && z < Z0 + H * 0.2) continue; a.ell((xa + xb) / 2, -d - 6, z, (xb - xa) / 2 + 3, 8, 15, 10, 6); a.ell((xa + xb) / 2, -d - 10, z - 24, (xb - xa) / 4, 6, 10, 8, 5); }
  }
  if (v.beads) for (let i = 2; i < n - 1; i += 3) { const z = Z0 + H * 0.2 + rnd(i * 3) * 30; if (z < zEnd(i) + 16) continue; a.ell(sx(i), -d - 6, z, 10, 10, 10, 8, 6); }
  a.rect(X0, -d - 12, X1, 0, 'EQUIP'); a.line(X0 + 14, -d, X1 - 14, -d, 'EQUIP-DETAIL');
  a.log('Added ' + (v.ring ? 'a wooden ring' : 'a dowel with end caps and hanging cords') + ', ' + n + ' strands with square-knot rows' + (v.beads ? ', wooden beads' : '') + ' and a ragged' + (v.taper ? ' V-shaped' : '') + ' fringe (plan and 3D).');
}
function drapes(a, v) {
  const { X0, X1, Z0, Z1, W, D } = a, ph = v.ph * IN, pw = v.pw * IN, zt = Z1 - ph - 6, zb = Z0 + 4, pud = (v.puddle || 0) * IN, per = v.per || 7;
  if (v.kind === 'box') {
    a.box(X0, -D, Z1 - ph, X1, 0, Z1); a.box(X0, -D - 0.01, Z1 - ph - 0.01, X1, -D + 6, Z1 - ph + 18); a.box(X0 + 14, -D + 6, Z1 - 16, X1 - 14, -D + 12, Z1);
    a.box(X0, -D, Z1 - 20, X1, 0, Z1);
  } else {
    a.box(X0, -D, Z1 - ph * 0.55, X1, 0, Z1);
    const rs = ph * 0.36, nsc = m.max(4, m.round(W / (rs * 1.7)));
    for (let k = 0; k < nsc; k++) { const x = X0 + rs * 0.9 + ((W - rs * 1.8) * k) / (nsc - 1); a.ycyl(-D, -D + 12, x, Z1 - ph * 0.55, rs, 16); }
    a.box(X0, -D, Z1 - 16, X1, 0, Z1);
  }
  const panels = v.panels === 2 ? [[X0 + 22, X0 + 22 + pw], [X1 - 22 - pw, X1 - 22]] : [[X0 + 22, X0 + 22 + pw]];
  for (const [xa, xb] of panels) {
    const ns = m.max(8, m.round((xb - xa) / 24)), sw = (xb - xa) / ns;
    for (let i = 0; i < ns; i++) {
      const dep = 22 + v.amp * (0.5 + 0.5 * m.sin((TAU * i) / per)), x = xa + i * sw;
      a.box(x, -dep - 8, zb + pud, x + sw, -16, zt);
      if (pud) a.box(x, -dep * 1.7 - 14, zb, x + sw, -16, zb + pud + 10);
      if (i % per === 0) a.ell(x + sw * 0.5, -dep - 8, zt - 22, sw * 0.8, 12, 34, 8, 6);
    }
    a.box(xa, -50, zt - 30, xb, -14, zt - 4);
    a.rect(xa, -D + 6, xb, -12, 'EQUIP-DETAIL');
  }
  a.rect(X0, -D, X1, 0, 'EQUIP');
  a.log('Added ' + (v.kind === 'box' ? 'a box pelmet with trim bands' : 'a scalloped pelmet of overlapping discs') + ' and ' + v.panels + ' drape panel' + (v.panels > 1 ? 's' : '') + ' of pinch-pleat folds with heading bands' + (pud ? ' and a puddled hem' : '') + ' (plan and 3D).');
}
function doormat(a, v) {
  const { X0, X1, YF, Z0, Z1, cx, cy, W, D } = a, tray = v.tray ? 36 : 0, bz = Z0 + tray, hwf = (y) => {
    if (v.shape === 'round') { const r = D / 2; return m.sqrt(m.max(0, r * r - (y - cy) * (y - cy))); }
    if (v.shape === 'half') return (W / 2) * m.sqrt(m.max(0, 1 - (y / D) * (y / D)));
    return W / 2;
  };
  const outline = (ins) => { const p = []; const N = 24; if (v.shape === 'rect') return [[X0 + ins, YF + ins], [X1 - ins, YF + ins], [X1 - ins, -ins], [X0 + ins, -ins]];
    if (v.shape === 'round') { const r = D / 2 - ins; for (let k = 0; k < N; k++) p.push([cx + r * m.cos((k / N) * TAU), cy + r * m.sin((k / N) * TAU)]); return p; }
    for (let k = 0; k <= N; k++) { const th = PI + (k / N) * PI; p.push([cx + (W / 2 - ins) * m.cos(th) * -1, -(D - ins) * m.sin((k / N) * PI)]); }
    p.push([X0 + ins, -ins]); p.push([X1 - ins, -ins]); return p.map((q) => q); };
  if (v.tray) { a.box(X0, YF, Z0, X1, YF + 18, Z0 + tray + 10); a.box(X0, -18, Z0, X1, 0, Z0 + tray + 10); a.box(X0, YF, Z0, X0 + 18, 0, Z0 + tray + 10); a.box(X1 - 18, YF, Z0, X1, 0, Z0 + tray + 10); a.box(X0 + 18, YF + 18, Z0, X1 - 18, -18, Z0 + 10); }
  const ins = v.tray ? 24 : 0, base = outline(ins);
  prismXY(a, base, bz, bz + 8);
  const bd = outline(ins + 10), bp = bd.concat([bd[0]]); a.tube(bp.map(([x, y]) => [x, y, bz + 12]), bp.map(() => 6.5), 6);
  const pitch = 14, y0 = YF + ins + 26, y1 = -ins - 26;
  for (let y = y0; y <= y1; y += pitch) { const hw = hwf(y) - ins - 26; if (hw < 20) continue; a.box(cx - hw, y, bz + 8, cx + hw, y + 7, bz + 8 + (v.cleat ? 4 : 12)); }
  if (v.bars) { const bh = bz + 8 + 18; for (let k = 0; k < v.bars; k++) { const yc = cy + (k - (v.bars - 1) / 2) * (D * 0.2); const hw = hwf(yc) - ins - 60; if (hw > 30) a.box(cx - hw, yc - 20, bz + 8, cx + hw, yc + 20, bh - 2); } }
  a.poly(outline(ins).map(([x, y]) => [x, y]), 'EQUIP'); a.poly(outline(ins + 10), 'EQUIP-DETAIL');
  a.log('Added ' + (v.tray ? 'a recessed boot tray frame, ' : '') + 'a backing slab, a beaded border and ' + 'rows of coir ridges' + (v.bars ? ' with ' + v.bars + ' raised bar' + (v.bars > 1 ? 's' : '') : '') + ' (plan and 3D).');
}
function runner(a, v) {
  const { X0, X1, YF, Z0, cx, cy, W, D } = a, fr = 70, x0 = X0 + fr, x1 = X1 - fr, y0 = YF + 6, y1 = -6;
  a.box(x0, y0, Z0, x1, y1, Z0 + 9);
  for (let y = y0 + 6; y < y1 - 6; y += 12) { for (const s of [0, 1]) { const xa = s ? x1 : x0 - fr, xb = s ? x1 + fr : x0; a.tube([[xa + (s ? 0 : 0), y, Z0 + 4], [xb, y, Z0 + 4]], [1.6, 1.6], 3); } }
  const L = x1 - x0, bw = 30;
  if (v.kind === 'bands') { const nb = v.bands; for (let k = 0; k < nb; k++) { if (k % 2) continue; const ya = y0 + 40 + ((y1 - y0 - 80) * k) / nb, yb = y0 + 40 + ((y1 - y0 - 80) * (k + 1)) / nb; a.box(x0 + 4, ya, Z0 + 9, x1 - 4, yb, Z0 + 16); } a.box(x0, y0, Z0 + 9, x1, y0 + 30, Z0 + 15); a.box(x0, y1 - 30, Z0 + 9, x1, y1, Z0 + 15); }
  if (v.kind === 'border') {
    a.frame(x0, y0, x1, y1, 0, 0, 0); a.box(x0, y0, Z0 + 9, x1, y0 + bw, Z0 + 16); a.box(x0, y1 - bw, Z0 + 9, x1, y1, Z0 + 16); a.box(x0, y0, Z0 + 9, x0 + bw, y1, Z0 + 16); a.box(x1 - bw, y0, Z0 + 9, x1, y1, Z0 + 16);
    const nm = v.med, step = (L - 160) / nm; for (let k = 0; k < nm; k++) { const xm = x0 + 80 + step * (k + 0.5), hy = (y1 - y0) * 0.32; prismXY(a, [[xm - step * 0.4, cy], [xm, cy + hy], [xm + step * 0.4, cy], [xm, cy - hy]], Z0 + 9, Z0 + 14); prismXY(a, [[xm - step * 0.2, cy], [xm, cy + hy * 0.5], [xm + step * 0.2, cy], [xm, cy - hy * 0.5]], Z0 + 14, Z0 + 18); }
  }
  if (v.kind === 'lozenge') { const nm = v.med, step = L / nm; for (let k = 0; k < nm; k++) { const xm = x0 + step * (k + 0.5), hy = (y1 - y0) * 0.4; prismXY(a, [[xm - step * 0.47, cy], [xm, cy + hy], [xm + step * 0.47, cy], [xm, cy - hy]], Z0 + 9, Z0 + 14); prismXY(a, [[xm - step * 0.3, cy], [xm, cy + hy * 0.6], [xm + step * 0.3, cy], [xm, cy - hy * 0.6]], Z0 + 14, Z0 + 19); prismXY(a, [[xm - step * 0.1, cy], [xm, cy + hy * 0.2], [xm + step * 0.1, cy], [xm, cy - hy * 0.2]], Z0 + 19, Z0 + 23); } a.box(x0, y0, Z0 + 9, x1, y0 + 20, Z0 + 14); a.box(x0, y1 - 20, Z0 + 9, x1, y1, Z0 + 14); }
  if (v.kind === 'weave') { for (let x = x0 + 8; x < x1 - 8; x += 22) a.box(x, y0 + 6, Z0 + 9, x + 10, y1 - 6, Z0 + 13); a.box(x0, y0, Z0 + 9, x1, y0 + 22, Z0 + 14); a.box(x0, y1 - 22, Z0 + 9, x1, y1, Z0 + 14); }
  if (v.kind === 'shag') { for (let i = 0; i < 260; i++) { const x = x0 + 14 + rnd(i) * (L - 28), y = y0 + 14 + rnd(i + 500) * (y1 - y0 - 28); a.cyl(x, y, Z0 + 9, Z0 + 19 + rnd(i + 90) * 8, 7, 5); } }
  if (v.roll) { const r = v.roll * IN, xr = x1 - r - 50; a.ycyl(y0 + 10, y1 - 10, xr, Z0 + r, r, 24); for (const [yy, rr] of [[y0 + 10, r], [y1 - 10, r]]) a.ycyl(yy - 4, yy + 4, xr, Z0 + r, rr * 0.45, 16); a.tube([[xr, y0 + 20, Z0 + 2 * r + 2], [xr, cy, Z0 + 2 * r + 4], [xr, y1 - 20, Z0 + 2 * r + 2]], [3, 3, 3], 4); a.box(xr - r, y0 + 70, Z0, xr + r, y1 - 70, Z0 + 4); }
  a.rect(x0, y0, x1, y1, 'EQUIP'); a.rect(x0 + 40, y0 + 40, x1 - 40, y1 - 40, 'EQUIP-DETAIL'); a.line(X0, cy, x0, cy); a.line(x1, cy, X1, cy);
  a.log('Added a rug slab, a ' + (v.kind === 'bands' ? 'striped field' : v.kind === 'border' ? 'raised border with medallions' : v.kind === 'lozenge' ? 'chain of stepped lozenges' : v.kind === 'weave' ? 'flat weave of raised ribs' : 'shag pile of upright tufts') + ', fringe at both ends' + (v.roll ? ' and one end rolled with a tie' : '') + ' (plan and 3D).');
}

// ================================================================================== ACCESSORIES
function globe(a, v) {
  const { cx, cy, Z0, Z1, W } = a, gr = v.gr * IN, T = (23.5 * PI) / 180, ct = m.cos(T), st = m.sin(T), RR = gr * 1.2, zc = Z1 - RR - 4;
  const G = (x, y, z) => [cx + x * ct + z * st, cy + y, zc - x * st + z * ct];
  a.ell(cx, cy, zc, gr, gr, gr, 28, 16);
  const loop = (f, n, t) => { const p = []; for (let k = 0; k <= n; k++) p.push(f((k / n) * TAU)); a.tube(p, p.map(() => t), 4); };
  const Rg = gr * 1.008;
  for (const phi of [0, 0.62, -0.62]) loop((th) => G(Rg * m.cos(phi) * m.cos(th), Rg * m.cos(phi) * m.sin(th), Rg * m.sin(phi)), 30, 1.8);
  for (const th0 of [0, PI / 2]) loop((ph) => G(Rg * m.cos(ph) * m.cos(th0), Rg * m.cos(ph) * m.sin(th0), Rg * m.sin(ph)), 30, 1.8);
  for (const [lon, lat] of [[-100, 40], [-60, -15], [10, 10], [20, 50], [80, 45], [120, 25], [135, -25], [-150, 65]]) {
    const lo = (lon * PI) / 180, la = (lat * PI) / 180, p = G(gr * 0.985 * m.cos(la) * m.cos(lo), gr * 0.985 * m.cos(la) * m.sin(lo), gr * 0.985 * m.sin(la));
    a.ell(p[0], p[1], p[2], gr * 0.15, gr * 0.15, gr * 0.15, 10, 6);
  }
  const pa = G(0, 0, RR), pb = G(0, 0, -RR); a.tube([pb, pa], [3.5, 3.5], 6); a.ell(pa[0], pa[1], pa[2], 7, 7, 7, 8, 5); a.ell(pb[0], pb[1], pb[2], 7, 7, 7, 8, 5);
  const rp = []; for (let k = 0; k <= 40; k++) { const th = (k / 40) * TAU; rp.push([cx + RR * m.cos(th), cy, zc + RR * m.sin(th)]); } a.tube(rp, rp.map(() => 5), 6);
  const zb = zc - RR, Rb = m.min(a.W, a.D) / 2 - 6;
  if (v.stand === 'turned') {
    const ph = zb - Z0; lathe(a, cx, cy, Z0, [[0, Rb], [10, Rb], [13, Rb * 0.7], [ph * 0.3, 18], [ph * 0.6, 12], [ph - 16, 22], [ph, 12]], 28);
  } else if (v.stand === 'slab') {
    const sh = m.max(30, (zb - Z0) * 0.55); a.box(cx - Rb, cy - Rb * 0.8, Z0, cx + Rb, cy + Rb * 0.8, Z0 + sh); a.box(cx - Rb + 10, cy - Rb * 0.8 + 10, Z0 + sh, cx + Rb - 10, cy + Rb * 0.8 - 10, Z0 + sh + 8); a.cyl(cx, cy, Z0 + sh, zb + 4, 14, 12); a.ell(cx, cy, zb, 18, 18, 12, 10, 6);
  } else if (v.stand === 'tripod') {
    for (let k = 0; k < 3; k++) { const th = PI / 2 + (k * TAU) / 3; a.tube([[cx + Rb * m.cos(th), cy + Rb * m.sin(th), Z0 + 6], [cx + 12 * m.cos(th), cy + 12 * m.sin(th), zb]], [8, 11], 8); a.cyl(cx + Rb * m.cos(th), cy + Rb * m.sin(th), Z0, Z0 + 10, 11, 8); }
    a.ell(cx, cy, zb, 20, 20, 14, 10, 6);
  } else {
    const RH = gr * 1.38; hoop(a, cx, cy, zc, RH, RH, 12, 40, 6); hoop(a, cx, cy, zc + 2, RH - 34, RH - 34, 6, 40, 5);
    a.tube([[cx - RR, cy, zc], [cx - RH, cy, zc]], [5, 5], 5); a.tube([[cx + RR, cy, zc], [cx + RH, cy, zc]], [5, 5], 5);
    for (let k = 0; k < 4; k++) { const th = PI / 4 + (k * PI) / 2; a.tube([[cx + Rb * m.cos(th), cy + Rb * m.sin(th), Z0 + 6], [cx + (Rb * 0.86) * m.cos(th), cy + (Rb * 0.86) * m.sin(th), (Z0 + zc) / 2], [cx + RH * m.cos(th), cy + RH * m.sin(th), zc]], [12, 13, 11], 8); a.cyl(cx + Rb * m.cos(th), cy + Rb * m.sin(th), Z0, Z0 + 12, 14, 8); }
    const sz = Z0 + (zc - Z0) * 0.32, sr = Rb * 0.9; const s = [0, 1, 2, 3, 0].map((k) => { const th = PI / 4 + (k * PI) / 2; return [cx + sr * m.cos(th), cy + sr * m.sin(th), sz]; }); a.tube(s, s.map(() => 6), 6);
    a.cyl(cx, cy, zb - 4, zb + 8, 14, 10);
  }
  a.circ(cx, cy, gr, 'EQUIP'); a.circ(cx, cy, m.min(a.W, a.D) / 2 - 6, 'EQUIP-DETAIL'); a.line(cx - RR, cy, cx + RR, cy);
  a.log('Added a globe on a tilted axis with graticule rings and raised land patches, a full meridian ring and ' + (v.stand === 'turned' ? 'a turned pedestal' : v.stand === 'slab' ? 'a wooden slab base on a post' : v.stand === 'tripod' ? 'a tripod of splayed legs' : 'a horizon ring on four legs with a stretcher ring') + ' (plan and 3D).');
}
function basket(a, v) {
  const { cx, cy, Z0, Z1, W, D } = a, H = a.H;
  if (v.kind === 'tote') {
    const ho = 60, x0 = a.X0 + ho, x1 = a.X1 - ho, y0 = a.YF + 6, y1 = -6, bh = Z0 + H * 0.82, nc = m.round(H * 0.82 / 17);
    for (let c = 0; c < nc; c++) { const z = Z0 + 14 + c * ((bh - Z0 - 14) / nc), o = (c % 2) * 4, hh = (bh - Z0 - 14) / nc - 2; a.box(x0 + o, y0, z, x1 - o, y0 + 9, z + hh); a.box(x0 + o, y1 - 9, z, x1 - o, y1, z + hh); a.box(x0, y0 + 9, z, x0 + 9, y1 - 9, z + hh); a.box(x1 - 9, y0 + 9, z, x1, y1 - 9, z + hh); }
    a.box(x0 + 9, y0 + 9, Z0 + 6, x1 - 9, y1 - 9, Z0 + 14); a.box(x0 - 3, y0 - 3, Z0, x1 + 3, y1 + 3, Z0 + 12);
    for (const [px, py] of [[x0, y0], [x1 - 14, y0], [x0, y1 - 14], [x1 - 14, y1 - 14]]) a.box(px - 2, py - 2, Z0 + 10, px + 16, py + 16, bh);
    a.box(x0 - 4, y0 - 4, bh, x1 + 4, y0 + 12, bh + 14); a.box(x0 - 4, y1 - 12, bh, x1 + 4, y1 + 4, bh + 14); a.box(x0 - 4, y0 - 4, bh, x0 + 12, y1 + 4, bh + 14); a.box(x1 - 12, y0 - 4, bh, x1 + 4, y1 + 4, bh + 14);
    for (const s of [-1, 1]) { const xe = s < 0 ? x0 : x1, p = []; for (let k = 0; k <= 12; k++) { const t = k / 12; p.push([xe + s * (ho - 14) * m.sin(PI * t), cy, bh - 6 + (Z1 - 8 - bh) * 0 - 70 * t + 20]); } a.tube(p, p.map(() => 7), 8); }
    a.rect(x0, y0, x1, y1, 'EQUIP'); a.rect(X0n(a), y0 + 40, x0, y1 - 40, 'EQUIP-DETAIL'); a.rect(x1, y0 + 40, a.X1, y1 - 40, 'EQUIP-DETAIL');
    a.log('Added a woven square body in offset slat courses with corner posts, a base, a rim band and two rope loop handles (plan and 3D).'); return;
  }
  const hOut = v.handle === 'side' ? 74 : 6, rx = W / 2 - hOut - 4, ry = D / 2 - 4;
  const zTop = v.kind === 'bail' ? Z0 + H * 0.62 : v.kind === 'lidded' ? Z0 + H * 0.78 : Z1 - 2, bodyH = zTop - Z0;
  const sc = (t) => (v.kind === 'tapered' ? 0.66 + 0.34 * t : v.kind === 'lidded' ? 0.9 + 0.1 * m.sin(PI * t * 0.8 + 0.3) : 0.88 + 0.12 * t);
  const N = 10;
  for (let i = 0; i < N; i++) { const t = (i + 0.5) / N; ellSlab(a, cx, cy, rx * sc(t), ry * sc(t), Z0 + (bodyH * i) / N, Z0 + (bodyH * (i + 1)) / N + 0.5, 26); }
  const nr = m.max(5, m.round(bodyH / 20));
  for (let i = 1; i <= nr; i++) { const t = i / nr; hoop(a, cx, cy, Z0 + bodyH * t - 2, rx * sc(t) + 2.5, ry * sc(t) + 2.5, 4, 26, 4); }
  for (let k = 0; k < 16; k++) { const th = (k / 16) * TAU, p = []; for (let j = 0; j <= 4; j++) { const t = j / 4; p.push([cx + (rx * sc(t) + 3) * m.cos(th), cy + (ry * sc(t) + 3) * m.sin(th), Z0 + 6 + (bodyH - 10) * t]); } a.tube(p, p.map(() => 2.4), 4); }
  hoop(a, cx, cy, zTop - 2, rx * sc(1) + 4, ry * sc(1) + 4, 7, 28, 6); hoop(a, cx, cy, Z0 + 4, rx * sc(0) + 4, ry * sc(0) + 4, 6, 28, 6);
  if (v.handle === 'side') for (const s of [-1, 1]) { const p = [], xs = rx * sc(1) + 4; for (let k = 0; k <= 12; k++) { const t = k / 12; p.push([cx + s * (xs + (hOut - 14) * m.sin(PI * t)), cy, zTop - 16 - 72 * t]); } a.tube(p, p.map(() => 6), 6); }
  if (v.kind === 'bail') { const p = [], rr = rx * sc(1) + 4; for (let k = 0; k <= 24; k++) { const th = (k / 24) * PI; p.push([cx + rr * m.cos(th), cy, zTop + (Z1 - 6 - zTop) * m.sin(th)]); } a.tube(p, p.map(() => 6), 6); for (const s of [-1, 1]) a.ell(cx + s * rr, cy, zTop, 11, 11, 11, 8, 6); }
  if (v.kind === 'lidded') { for (let i = 0; i < 6; i++) { const t = i / 6, s = 1.05 - 0.78 * m.pow(t, 1.4); ellSlab(a, cx, cy, rx * 0.99 * s, ry * 0.99 * s, zTop + (Z1 - 14 - zTop) * t, zTop + (Z1 - 14 - zTop) * (i + 1) / 6 + 0.5, 26); } a.cyl(cx, cy, Z1 - 16, Z1 - 6, 14, 12); a.ell(cx, cy, Z1 - 8, 17, 17, 8, 10, 6); hoop(a, cx, cy, zTop + 4, rx * 1.05, ry * 1.05, 6, 28, 5); }
  a.ellp(cx, cy, rx * sc(1), ry * sc(1), 'EQUIP'); a.ellp(cx, cy, rx * sc(0), ry * sc(0), 'EQUIP-DETAIL');
  a.log('Added a woven ' + (v.kind === 'tapered' ? 'tapered' : 'round or oval') + ' body in stacked sections with weave rings, ribs, a rim band and a base ring' + (v.handle === 'side' ? ', two side handle loops' : '') + (v.kind === 'bail' ? ', a swing bail handle with eyelets' : '') + (v.kind === 'lidded' ? ', a domed lid with a knob' : '') + ' (plan and 3D).');
}
const X0n = (a) => a.X0;
function organiser(a, v) {
  const { X0, X1, YF, Z0, Z1, cx, cy, W, D } = a, H = a.H, tray = v.tray ? 14 : 0, zb = Z0 + tray;
  if (v.tray) { a.box(X0, YF, Z0, X1, 0, Z0 + tray); a.box(X0, YF, Z0 + tray, X1, YF + 8, Z0 + tray + 10); a.box(X0, -8, Z0 + tray, X1, 0, Z0 + tray + 10); a.box(X0, YF + 8, Z0 + tray, X0 + 8, -8, Z0 + tray + 10); a.box(X1 - 8, YF + 8, Z0 + tray, X1, -8, Z0 + tray + 10); }
  const BW = { cup: 90, rack: 130, drawers: 130, pad: 110 }, gap = 14, tot = v.parts.reduce((s, p) => s + BW[p], 0) + gap * (v.parts.length - 1), mg = v.tray ? 16 : 4, s = (W - 2 * mg) / tot;
  let x = X0 + mg; const dep = D - 2 * mg;
  for (const p of v.parts) {
    const wp = BW[p] * s, xc = x + wp / 2;
    if (p === 'cup') {
      const r = m.min(wp, dep) / 2 - 1, ch = H * 0.52; a.cyl(xc, cy, zb, zb + ch, r, 24); hoop(a, xc, cy, zb + ch, r, r, 3, 24, 5); hoop(a, xc, cy, zb + 4, r + 1, r + 1, 2.5, 24, 4); a.cyl(xc, cy, zb + ch - 1, zb + ch, r - 4, 20);
      for (let k = 0; k < 6; k++) { const th = (k / 6) * TAU, tx = xc + r * 0.45 * m.cos(th) + 10 * m.cos(th), ty = cy + r * 0.45 * m.sin(th) + 10 * m.sin(th), ztop = Z1 - 6 - (k % 3) * 14; a.tube([[xc + r * 0.2 * m.cos(th), cy + r * 0.2 * m.sin(th), zb + ch * 0.5], [tx, ty, ztop - 10]], [4, 4], 5); a.cone(tx, ty, ztop - 12, ztop, 4, 1, 5); }
      a.circ(xc, cy, r, 'EQUIP'); a.circ(xc, cy, r - 5, 'EQUIP-DETAIL');
    } else if (p === 'rack') {
      const hh = H * 0.62, y0 = cy - dep / 2, y1 = cy + dep / 2; a.box(x, y0, zb, x + wp, y1, zb + 12);
      for (let k = 0; k < 4; k++) { const xx = x + (wp - 6) * (k / 3); prismX(a, [[y0 + 6, zb + 12], [y1, zb + 12], [y1, zb + 12 + hh], [y0 + 6, zb + 12 + hh * 0.42]], xx, xx + 6); }
      a.box(x, y1 - 6, zb + 12, x + wp, y1, zb + 12 + hh);
      for (let k = 0; k < 3; k++) { const xx = x + (wp - 6) * ((k + 0.5) / 3.0) - 4; a.box(xx - 2, y0 + 20, zb + 14, xx + 8, y1 - 14, zb + 12 + hh * 0.7); }
      a.rect(x, y0, x + wp, y1, 'EQUIP'); for (let k = 1; k < 3; k++) a.line(x + (wp * k) / 3, y0, x + (wp * k) / 3, y1);
    } else if (p === 'drawers') {
      const hh = H * 0.9, y0 = cy - dep / 2, y1 = cy + dep / 2; a.box(x, y0, zb, x + wp, y1, zb + hh);
      for (let k = 0; k < 3; k++) { const z0 = zb + 6 + k * ((hh - 12) / 3); a.box(x + 4, y0 - 3, z0, x + wp - 4, y0, z0 + (hh - 12) / 3 - 4); a.ell(xc, y0 - 6, z0 + (hh - 12) / 6 - 2, 5, 5, 5, 8, 5); }
      a.box(x - 2, y0 - 2, zb + hh, x + wp + 2, y1 + 2, zb + hh + 3); a.rect(x, y0, x + wp, y1, 'EQUIP');
    } else {
      const hh = H * 0.22, y0 = cy - dep / 2 + 8, y1 = cy + dep / 2 - 8; a.box(x, y0, zb, x + wp, y1, zb + hh); a.box(x + 3, y0 + 3, zb + hh, x + wp - 3, y1 - 3, zb + hh + 2); a.box(x, y1 - 6, zb + hh, x + wp, y1, zb + hh + 8);
      a.rect(x, y0, x + wp, y1, 'EQUIP');
    }
    x += wp + gap * s;
  }
  a.outline('EQUIP-DETAIL');
  a.log('Added ' + (v.tray ? 'a lipped tray and ' : '') + v.parts.map((p) => p === 'cup' ? 'a pen cup with pens' : p === 'rack' ? 'a sloped letter rack with letters' : p === 'drawers' ? 'a three-drawer unit with knobs' : 'a notepad block').join(', ') + ' (plan and 3D).');
}
function jars(a, v) {
  const { X0, Z0, YF, cx, cy, W, D } = a, tray = v.tray ? 16 : 0, zb0 = Z0 + tray;
  if (v.tray) { a.box(a.X0, YF, Z0, a.X1, 0, Z0 + tray); a.box(a.X0, YF, Z0 + tray, a.X1, YF + 8, Z0 + tray + 8); a.box(a.X0, -8, Z0 + tray, a.X1, 0, Z0 + tray + 8); a.box(a.X0, YF, Z0 + tray, a.X0 + 8, 0, Z0 + tray + 8); a.box(a.X1 - 8, YF, Z0 + tray, a.X1, 0, Z0 + tray + 8); }
  const rs = v.jars.map(([h, w]) => (w * IN) / 2), gap = 16, tot = rs.reduce((s, r) => s + 2 * r, 0) + gap * (v.jars.length - 1); let x = cx - tot / 2;
  v.jars.forEach(([h, w, cont], j) => {
    const r = rs[j], xc = x + r; x += 2 * r + gap;
    const fh = v.foot ? 70 : 0, z0 = zb0 + fh, hj = h * IN - tray - fh;
    if (fh) lathe(a, xc, cy, zb0, [[0, r * 0.7], [8, r * 0.7], [14, r * 0.2], [fh - 12, r * 0.18], [fh, r * 0.55]], 22);
    a.cyl(xc, cy, z0, z0 + 7, r * 0.66, 22);
    const gp = [[0.05, 0.68], [0.12, 0.96], [0.3, 1], [0.6, 1], [0.76, 0.86], [0.84, 0.54], [0.89, 0.5]];
    for (let k = 0; k < 8; k++) { const th = (k / 8) * TAU; a.tube(gp.map(([t, f]) => [xc + (r * f + 1) * m.cos(th), cy + (r * f + 1) * m.sin(th), z0 + hj * t]), gp.map(() => 1.3), 4); }
    for (const [t, f] of gp.slice(1)) hoop(a, xc, cy, z0 + hj * t, r * f + 1, r * f + 1, 1.5, 22, 4);
    lathe(a, xc, cy, z0, [[hj * 0.88, r * 0.58], [hj * 0.92, r * 0.62], [hj * 0.945, r * 0.6], [hj * 0.97, r * 0.42], [hj * 0.985, r * 0.14]], 22); a.ell(xc, cy, z0 + hj * 0.985 + 4, r * 0.1, r * 0.1, r * 0.08, 8, 5);
    const cr = r * 0.26, fill = z0 + hj * 0.58, nl = m.max(1, m.floor((fill - z0 - 10) / (cr * 1.5)));
    for (let l = 0; l < nl; l++) {
      const z = z0 + 8 + cr + l * cr * 1.5, nb = 6, rho = (r * 0.8 - cr) * 0.95;
      for (let b = 0; b < nb + 1; b++) {
        const th = (b / nb) * TAU + l * 0.6, px = b === nb ? xc : xc + rho * m.cos(th), py = b === nb ? cy : cy + rho * m.sin(th);
        if (cont === 'cubes') a.box(px - cr * 0.55, py - cr * 0.55, z - cr * 0.55, px + cr * 0.55, py + cr * 0.55, z + cr * 0.55);
        else if (cont === 'shells') a.ell(px, py, z, cr, cr * 0.8, cr * 0.4, 6, 4);
        else if (cont === 'pebbles') a.ell(px, py, z, cr * (0.9 + 0.3 * rnd(b + l * 7)), cr * 0.8, cr * 0.65, 6, 4);
        else if (cont === 'salts') a.cone(px, py, z - cr * 0.5, z + cr * 0.6, cr * 0.5, 2, 6);
        else a.ell(px, py, z, cr, cr, cr, 6, 4);
      }
    }
    a.box(xc - r * 0.46, cy - r - 2.5, z0 + hj * 0.3, xc + r * 0.46, cy - r + 1.5, z0 + hj * 0.5); a.line(xc - r * 0.32, cy - r, xc + r * 0.32, cy - r);
    a.circ(xc, cy, r, 'EQUIP'); a.circ(xc, cy, r * 0.5, 'EQUIP-DETAIL');
  });
  a.outline('EQUIP-HIDDEN');
  a.log('Added ' + v.jars.length + ' jar' + (v.jars.length > 1 ? 's' : '') + ' drawn as ribs and rings with a thick base, lid, knob, label plate and ' + v.jars.map((j) => j[2]).filter((c, i, ar) => ar.indexOf(c) === i).join(' and ') + ' inside' + (v.tray ? ', on a lipped tray' : '') + (v.foot ? ', raised on a pedestal foot' : '') + ' (plan and 3D).');
}

// ================================================================================== FINISHES
function mouldFrames(a, v) {
  const { X0, X1, Z0, Z1, W, H } = a, w = 44;
  a.box(X0, -8, Z0, X1, 0, Z1);
  a.box(X0, -20, Z0, X1, 0, Z0 + 130); a.box(X0, -26, Z0 + 118, X1, 0, Z0 + 130);
  a.box(X0, -14, Z1 - 90, X1, 0, Z1 - 60); a.box(X0, -30, Z1 - 60, X1, 0, Z1 - 30); a.box(X0, -44, Z1 - 30, X1, 0, Z1);
  const frameAt = (x0, z0, x1, z1) => {
    a.frame(x0, z0, x1, z1, -22, -8, w); a.frame(x0 + w * 0.25, z0 + w * 0.25, x1 - w * 0.25, z1 - w * 0.25, -34, -22, w * 0.5);
    if (v.corners) for (const [cxp, czp] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { a.box(cxp - w * 0.55, -36, czp - w * 0.55, cxp + w * 0.55, -8, czp + w * 0.55); a.ycyl(-43, -36, cxp, czp, w * 0.32, 10); }
    a.rect(x0, -34, x1, 0, 'EQUIP-DETAIL');
  };
  let zA0 = Z0 + 130 + 70, zA1 = Z1 - 90 - 70;
  if (v.rail) {
    const rz = Z0 + v.rail * IN; a.box(X0, -16, rz - 14, X1, 0, rz); a.box(X0, -24, rz, X1, 0, rz + 50); a.box(X0, -32, rz + 50, X1, 0, rz + 66);
    if (v.dado) { const n = v.nx, mg = 80, g = 60, fw = (W - 2 * mg - (n - 1) * g) / n; for (let k = 0; k < n; k++) { const x0 = X0 + mg + k * (fw + g); frameAt(x0, Z0 + 130 + 70, x0 + fw, rz - 14 - 70); } }
    zA0 = rz + 66 + 70;
  }
  if (v.rows > 0) {
    const n = v.nx, mg = 80, g = 60, fw = (W - 2 * mg - (n - 1) * g) / n, rh = (zA1 - zA0 - (v.rows - 1) * g) / v.rows;
    for (let r = 0; r < v.rows; r++) for (let k = 0; k < n; k++) { const x0 = X0 + mg + k * (fw + g), z0 = zA0 + r * (rh + g); frameAt(x0, z0, x0 + fw, z0 + rh); }
  }
  a.outline(); a.line(X0, -8, X1, -8);
  a.log('Added a backing wall, a skirting with cap, a stepped crown' + (v.rail ? ', a chair rail' : '') + ' and ' + (v.rows > 0 ? v.rows * v.nx : 0) + (v.dado ? ' + ' + v.nx : '') + ' applied two-layer moulding frames' + (v.corners ? ' with corner blocks and rosettes' : '') + ' (plan and 3D).');
}
function fluted(a, v) {
  const { X0, X1, Z0, Z1, W, cx } = a, fr = v.fr, back = 8, plinth = v.trim ? 150 : 0, corn = v.trim ? 110 : 0, edge = fr + 8;
  a.box(X0, -back, Z0, X1, 0, Z1);
  const n = m.floor((W - 2 * edge) / v.sp) + 1, st = (W - 2 * edge) / (n - 1), rise = (v.arch || 0) * IN, zTop = Z1 - corn - 6;
  for (let k = 0; k < n; k++) { const x = X0 + edge + k * st, f = (2 * (x - cx)) / W, zt = zTop - rise * f * f * 1.0; a.cyl(x, -back, Z0 + plinth, zt, fr, 8); }
  if (rise) { const p = []; for (let k = 0; k <= 24; k++) { const x = X0 + edge + ((W - 2 * edge) * k) / 24, f = (2 * (x - cx)) / W; p.push([x, -back - 4, zTop - rise * f * f + 8]); } a.tube(p, p.map(() => 14), 6); a.box(X0, -back - 14, zTop - rise + 30, X0 + edge, 0, Z1); a.box(X1 - edge, -back - 14, zTop - rise + 30, X1, 0, Z1); }
  if (v.trim) {
    const pd = back + fr + 12; a.box(X0, -pd, Z0, X1, 0, Z0 + plinth); a.box(X0, -pd - 8, Z0 + plinth - 22, X1, 0, Z0 + plinth);
    a.box(X0, -pd, Z1 - 60, X1, 0, Z1); a.box(X0, -pd - 14, Z1 - 30, X1, 0, Z1); a.box(X0, -(back + fr + 6), Z1 - corn, X1, 0, Z1 - 60);
  }
  a.outline(); a.line(X0, -back, X1, -back);
  a.log('Added a backing board, ' + n + ' vertical half-round ' + (fr > 12 ? 'flutes' : 'reeds') + (v.trim ? ', a plinth and a stepped cornice' : '') + (rise ? ' and an arched top with a moulding band' : '') + ' (plan and 3D).');
}
function glassBlock(a, v) {
  const { X0, X1, Z0, Z1, W, H, D } = a, fr = v.frame ? 40 : 0, g = 6.35, bs = v.bs * IN, cell = bs + g, sx = X0 + fr + (W - 2 * fr - v.nx * cell) / 2, sz = Z0 + fr + (H - 2 * fr - v.ny * cell) / 2 + (v.sill ? 12 : 0);
  if (v.frame) { a.frame(X0, Z0, X1, Z1, -D, 0, fr); if (v.sill) a.box(X0 - 0, -D, Z0, X1, 0, Z0 + 56); }
  for (let i = 0; i <= v.nx; i++) a.box(sx + i * cell - g / 2 - 0.5, -D + 10, sz - g / 2, sx + i * cell + g / 2, -10, sz + v.ny * cell - g / 2 + g);
  for (let j = 0; j <= v.ny; j++) a.box(sx - g / 2, -D + 10, sz + j * cell - g / 2, sx + v.nx * cell + g / 2, -10, sz + j * cell + g / 2);
  for (let i = 0; i < v.nx; i++) for (let j = 0; j < v.ny; j++) {
    const bx = sx + i * cell + g / 2, bz = sz + j * cell + g / 2;
    a.box(bx, -D + 4, bz, bx + bs, -4, bz + bs); a.box(bx + 14, -D, bz + 14, bx + bs - 14, -D + 4, bz + bs - 14);
    if (v.ribs) for (let k = 0; k < 5; k++) a.box(bx + 18 + (k * (bs - 38)) / 4, -D - 0.01, bz + 18, bx + 21 + (k * (bs - 38)) / 4, -D + 7, bz + bs - 18);
    if (v.ribs === 'cross') for (let k = 0; k < 3; k++) a.box(bx + 18, -D - 0.01, bz + 22 + (k * (bs - 52)) / 2, bx + bs - 18, -D + 7, bz + 25 + (k * (bs - 52)) / 2);
  }
  a.outline(); a.rect(sx, -D + 10, sx + v.nx * cell, -10, 'EQUIP-DETAIL');
  a.log('Added ' + v.nx * v.ny + ' glass blocks with a raised face panel' + (v.ribs ? ' and ' + (v.ribs === 'cross' ? 'cross' : 'vertical') + ' ribs' : '') + ', mortar joints' + (v.frame ? ', a timber frame' + (v.sill ? ' and a sill' : '') : '') + ' (plan and 3D).');
}
function linFire(a, v) {
  const { X0, X1, Z0, Z1, W, D, cx } = a, sw = v.sw * IN, hb = (v.hearth || 0) * IN, fz0 = Z0 + hb, fh = v.fh * IN, fz1 = fz0 + fh, bw = 90, tw = 110;
  if (hb) { a.box(X0, -D, Z0, X1, 0, fz0); a.box(X0, -D - 0.01, fz0 - 14, X1, -D + 20, fz0); }
  const ox0 = X0 + sw, ox1 = X1 - sw, oz0 = fz0 + bw, oz1 = fz1 - tw, fd = 46;
  a.box(X0, -fd, fz0, X1, 0, fz1);
  a.box(X0, -D, fz0, ox0, -fd, fz1); a.box(ox1, -D, fz0, X1, -fd, fz1); a.box(ox0, -D, fz0, ox1, -fd, oz0); a.box(ox0, -D, oz1, ox1, -fd, fz1);
  a.frame(ox0 - 20, oz0 - 20, ox1 + 20, oz1 + 20, -D - 0.01, -D + 14, 20);
  a.box(ox0 + 20, -D + 30, oz0, ox1 - 20, -fd - 60, oz0 + 40);
  const nP = m.floor((ox1 - ox0 - 80) / 46);
  for (let k = 0; k < nP; k++) for (const [dy, dz] of [[0, 52], [60, 46]]) { const x = ox0 + 40 + 23 + k * 46 + (dy ? 20 : 0); a.ell(x, -D + 90 + dy, oz0 + dz, 22, 20, 14, 5, 3); }
  const nf = m.floor((ox1 - ox0 - 120) / 64);
  for (let k = 0; k < nf; k++) { const x = ox0 + 60 + (k + 0.5) * ((ox1 - ox0 - 120) / nf), h = 90 + 70 * rnd(k + 3), y = -D + 110; a.tube([[x, y, oz0 + 56], [x + 8 * (rnd(k) - 0.5) * 2, y, oz0 + 56 + h * 0.6], [x, y, oz0 + 56 + h]], [14, 9, 1], 6); }
  if (v.kind === 'tv') {
    const tz0 = fz1 + 40, tz1 = Z1 - 60, tx0 = X0 + sw * 0.7, tx1 = X1 - sw * 0.7; a.box(X0, -60, fz1, X1, 0, Z1); a.frame(tx0, tz0, tx1, tz1, -66, -44, 36); a.box(tx0 + 36, -48, tz0 + 36, tx1 - 36, -40, tz1 - 36);
  }
  if (v.kind === 'shelves') {
    for (const [xa, xb] of [[X0, X0 + sw * 0.6], [X1 - sw * 0.6, X1]]) for (let k = 0; k < 4; k++) a.box(xa, -D, fz0 + 50 + k * (fh * 0.28), xb, 0, fz0 + 50 + k * (fh * 0.28) + 36);
  }
  a.rect(X0, -D, X1, 0, 'EQUIP'); a.rect(ox0, -D, ox1, -fd, 'EQUIP-DETAIL'); a.line(ox0 + 20, -D + 110, ox1 - 20, -D + 110);
  a.log('Added a wall-hung surround' + (hb ? ' on a floating hearth bench' : '') + ' with a firebox opening, a glass frame, a burner trough with stone media and ' + nf + ' flame tongues' + (v.kind === 'tv' ? ', and a framed recess panel above' : v.kind === 'shelves' ? ' and side shelves' : '') + ' (plan and 3D).');
}

// ---------------------------------------------------------------- vs helpers
const gl = (label, stand, gr, ph) => { const Wn = stand === 'floor' ? m.round(2.9 * gr + 3) : m.round(2.5 * gr + 2); return [label, Wn, Wn, m.round((ph + 2.4 * gr + 0.3) * 10) / 10, 0, { stand, gr }]; };
const gb = (label, nx, ny, bs, ribs, frame, sill) => { const cell = bs + 0.25, W = nx * cell + 0.25 + (frame ? 3.2 : 0), H = ny * cell + 0.25 + (frame ? 3.2 : 0) + (sill ? 0.5 : 0); return [label, m.round(W * 10) / 10, 4, m.round(H * 10) / 10, 0, { nx, ny, bs, ribs, frame, sill }]; };

export default [
  // ---------------------------------------------------------------- lighting (28)
  fam({ cat: 'interior/lighting', title: 'Generic tripod floor lamp', desc: (v) => `Floor lamp on three tapered splayed legs with a hub, a cross brace${v.shelf ? ', a round shelf' : ''} and a ${v.srt && v.srt !== v.sr ? 'conical' : 'drum'} shade${v.pleat ? ' with pleat ribs' : ''}.`,
    vs: [['drum shade, 58 in', 22, 22, 58, 0, { hub: 0.5, sr: 8, sh: 11 }], ['drum shade, 62 in', 26, 26, 62, 0, { hub: 0.52, sr: 10, sh: 12 }], ['conical shade, 60 in', 24, 24, 60, 0, { hub: 0.5, sr: 11, srt: 6, sh: 13 }], ['conical shade, 66 in', 26, 26, 66, 0, { hub: 0.52, sr: 12, srt: 7, sh: 14 }], ['drum with shelf, 64 in', 26, 26, 64, 0, { hub: 0.55, sr: 9, sh: 12, shelf: true }], ['pleated drum, 70 in', 28, 28, 70, 0, { hub: 0.56, sr: 10, sh: 13, pleat: true }], ['empire shade, 56 in', 22, 22, 56, 0, { hub: 0.5, sr: 9, srt: 6, sh: 11, empire: true }], ['mini tripod, 48 in', 20, 20, 48, 0, { hub: 0.5, sr: 7, sh: 9 }]], build: tripod }),
  fam({ cat: 'interior/lighting', title: 'Generic flush mount ceiling fixture', desc: (v) => v.kind === 'drum' ? `Ceiling-mounted drum fixture with a trim plate, a diffuser${v.rib ? ', ribs' : ''} and screw caps.` : v.kind === 'dome' ? 'Ceiling-mounted glass dome fixture with a rim ring, cut bands and finials.' : 'Semi-flush fixture with a canopy, three chains and a bowl shade.',
    vs: [['drum, 12 in', 12, 12, 6, 90, { kind: 'drum' }], ['drum, 16 in', 16, 16, 7, 89, { kind: 'drum', rib: true }], ['drum, 20 in', 20, 20, 8, 88, { kind: 'drum', rib: true }], ['glass dome, 14 in', 14, 14, 8, 88, { kind: 'dome' }], ['glass dome, 18 in', 18, 18, 10, 86, { kind: 'dome' }], ['bowl shade, 16 in', 16, 16, 12, 84, { kind: 'semi' }], ['bowl shade, 20 in', 20, 20, 14, 82, { kind: 'semi' }]], build: flush }),
  fam({ cat: 'interior/lighting', title: 'Generic wheel chandelier', desc: (v) => `Iron ring chandelier with four chains, ${v.spokes} spokes${v.inner ? ', an inner ring' : ''}, a drop finial and ${v.n}${v.inner ? ' + ' + v.n / 2 : ''} candle cups with flames.`,
    vs: [['24 in, 6 candles', 24, 24, 34, 62, { n: 6, spokes: 4 }], ['30 in, 8 candles', 30, 30, 38, 58, { n: 8, spokes: 4 }], ['36 in, 8 candles', 36, 36, 42, 54, { n: 8, spokes: 6 }], ['42 in, 10 candles', 42, 42, 46, 50, { n: 10, spokes: 6 }], ['36 in, double ring, 12 candles', 36, 36, 44, 52, { n: 8, spokes: 6, inner: true }], ['48 in, double ring, 16 candles', 48, 48, 50, 46, { n: 12, spokes: 8, inner: true }]], build: wheelChandelier }),
  fam({ cat: 'interior/lighting', title: 'Generic halo ring pendant', desc: (v) => `Ceiling plate with a driver box and ${v.rings.length} LED ring${v.rings.length > 1 ? 's' : ''} hung on three thin cords each.`,
    vs: [['single ring, 20 in', 22, 22, 40, 56, { t: 12, rings: [{ r: 10, drop: 36 }] }], ['single ring, 28 in', 30, 30, 40, 56, { t: 13, rings: [{ r: 14, drop: 36 }] }], ['single ring, 36 in', 38, 38, 44, 52, { t: 14, rings: [{ r: 18, drop: 40 }] }], ['stacked pair, 28 in', 30, 30, 48, 48, { t: 12, rings: [{ r: 14, drop: 28 }, { r: 14, drop: 40 }] }], ['nested pair, 36 in', 38, 38, 48, 48, { t: 12, rings: [{ r: 18, drop: 36 }, { r: 11, drop: 44 }] }], ['nested trio, 44 in', 46, 46, 52, 44, { t: 12, rings: [{ r: 22, drop: 34 }, { r: 15, drop: 42 }, { r: 8, drop: 50 }] }], ['stacked pair, 20 in', 22, 22, 44, 52, { t: 11, rings: [{ r: 10, drop: 30 }, { r: 10, drop: 40 }] }]], build: halo }),
  // ---------------------------------------------------------------- soft (27)
  fam({ cat: 'interior/soft', title: 'Generic macrame wall hanging', desc: (v) => `Wall hanging of ${v.ring ? 'a wooden ring' : 'a dowel with end caps'}, knotted strands in ${v.rows} rows${v.beads ? ', wooden beads' : ''} and a ragged${v.taper ? ' V-shaped' : ''} fringe.`,
    vs: [['dowel, 12 in wide', 12, 2, 24, 40, { sp: 0.75, rows: 3, taper: false }], ['dowel, 18 in wide', 18, 2, 30, 38, { sp: 0.75, rows: 4, beads: true }], ['dowel, 24 in wide', 24, 2, 36, 36, { sp: 0.8, rows: 5 }], ['dowel, 30 in wide, long', 30, 2, 48, 30, { sp: 0.8, rows: 6, beads: true }], ['tapered, 20 in wide', 20, 2, 36, 36, { sp: 0.75, rows: 4, taper: true }], ['wooden ring top, 16 in', 16, 2, 34, 38, { sp: 0.75, rows: 4, ring: 3.5, beads: true }], ['wide tapered, 36 in', 36, 2, 44, 32, { sp: 0.85, rows: 6, taper: true, beads: true }]], build: macrame }),
  fam({ cat: 'interior/soft', title: 'Generic pelmet and pleated drapes', desc: (v) => `${v.kind === 'box' ? 'Box pelmet with trim bands' : 'Scalloped pelmet of overlapping discs'} over ${v.panels} pinch-pleat drape panel${v.panels > 1 ? 's' : ''}${v.puddle ? ' with a puddled hem' : ''}.`,
    vs: [['box pelmet, one panel, 36 in', 36, 8, 84, 0, { kind: 'box', panels: 1, pw: 22, ph: 10, amp: 30 }], ['box pelmet, pair, 60 in', 60, 8, 90, 0, { kind: 'box', panels: 2, pw: 24, ph: 10, amp: 32 }], ['box pelmet, pair, puddled, 84 in', 84, 9, 96, 0, { kind: 'box', panels: 2, pw: 30, ph: 12, amp: 36, puddle: 3 }], ['scalloped pelmet, pair, 72 in', 72, 8, 92, 0, { kind: 'scal', panels: 2, pw: 26, ph: 12, amp: 32 }], ['scalloped pelmet, one panel, 40 in', 40, 8, 86, 0, { kind: 'scal', panels: 1, pw: 24, ph: 11, amp: 30 }], ['box pelmet, pair, 96 in', 96, 9, 100, 0, { kind: 'box', panels: 2, pw: 34, ph: 12, amp: 38 }], ['scalloped pelmet, pair, puddled, 120 in', 120, 10, 108, 0, { kind: 'scal', panels: 2, pw: 40, ph: 14, amp: 40, puddle: 4 }]], build: drapes }),
  fam({ cat: 'interior/soft', title: 'Generic entry doormat', desc: (v) => `${v.shape === 'rect' ? 'Rectangular' : v.shape === 'round' ? 'Round' : 'Half-round'} entry mat with a backing slab, a beaded border and rows of coir ridges${v.bars ? ' with ' + v.bars + ' raised bar' + (v.bars > 1 ? 's' : '') : ''}${v.tray ? ', set in a recessed boot tray frame' : ''}.`,
    vs: [['rectangular ridged, 18 x 30 in', 30, 18, 1.1, 0, { shape: 'rect' }], ['rectangular with one bar, 24 x 36 in', 36, 24, 1.2, 0, { shape: 'rect', bars: 1 }], ['rectangular with two bars, 30 x 48 in', 48, 30, 1.2, 0, { shape: 'rect', bars: 2 }], ['half round, 18 x 30 in', 30, 18, 1.2, 0, { shape: 'half', bars: 1 }], ['round, 30 in', 30, 30, 1.2, 0, { shape: 'round', bars: 1 }], ['in boot tray, 24 x 36 in', 36, 24, 2.2, 0, { shape: 'rect', tray: true, bars: 1 }]], build: doormat }),
  fam({ cat: 'interior/soft', title: 'Generic runner rug, hall', desc: (v) => `Narrow runner rug with fringe at both ends and a ${v.kind === 'bands' ? 'striped field' : v.kind === 'border' ? 'raised border with medallions' : v.kind === 'lozenge' ? 'chain of stepped lozenges' : v.kind === 'weave' ? 'flat weave of raised ribs' : 'shag pile of upright tufts'}${v.roll ? ' and one end rolled with a tie' : ''}.`,
    vs: [['striped, 27 x 96 in', 100, 27, 1, 0, { kind: 'bands', bands: 7 }], ['striped, 27 x 120 in', 124, 27, 1, 0, { kind: 'bands', bands: 9 }], ['bordered with medallions, 30 x 96 in', 100, 30, 1, 0, { kind: 'border', med: 4 }], ['bordered, 30 x 144 in, rolled end', 148, 30, 6, 0, { kind: 'border', med: 6, roll: 2.4 }], ['stepped lozenges, 30 x 120 in', 124, 30, 1, 0, { kind: 'lozenge', med: 5 }], ['flat weave, 24 x 72 in', 76, 24, 1, 0, { kind: 'weave' }], ['shag, 30 x 96 in', 100, 30, 1.2, 0, { kind: 'shag' }]], build: runner }),
  // ---------------------------------------------------------------- accessories (27)
  fam({ cat: 'interior/accessories', title: 'Generic desk globe', desc: (v) => `Globe on a tilted axis with graticule rings and land patches in a meridian ring, on ${v.stand === 'turned' ? 'a turned pedestal' : v.stand === 'slab' ? 'a wooden slab base' : v.stand === 'tripod' ? 'a tripod of splayed legs' : 'four legs under a horizon ring with a stretcher ring'}.`,
    vs: [gl('turned base, 6 in globe', 'turned', 3, 3), gl('turned base, 10 in globe', 'turned', 5, 4.5), gl('slab base, 8 in globe', 'slab', 4, 3.5), gl('slab base, 12 in globe', 'slab', 6, 4.5), gl('tripod, 12 in globe', 'tripod', 6, 8), gl('floor stand, 16 in globe', 'floor', 8, 18), gl('floor stand, 20 in globe', 'floor', 10, 20)], build: globe }),
  fam({ cat: 'interior/accessories', title: 'Generic wicker storage basket', desc: (v) => v.kind === 'tote' ? 'Square woven tote in offset slat courses with corner posts, a rim and two rope loop handles.' : `Woven ${v.kind === 'tapered' ? 'tapered' : 'round or oval'} basket with weave rings and ribs${v.handle === 'side' ? ', side handle loops' : ''}${v.kind === 'bail' ? ', a swing bail handle' : ''}${v.kind === 'lidded' ? ' and a domed lid with a knob' : ''}.`,
    vs: [['round open, 12 in', 12, 12, 9, 0, { kind: 'open', handle: 'none' }], ['round with side handles, 16 in', 20, 16, 12, 0, { kind: 'open', handle: 'side' }], ['oval with bail handle, 18 x 12 in', 18, 12, 16, 0, { kind: 'bail', handle: 'none' }], ['tapered planter basket, 10 in', 10, 10, 11, 0, { kind: 'tapered', handle: 'none' }], ['lidded round hamper, 18 in', 18, 18, 24, 0, { kind: 'lidded', handle: 'none' }], ['lidded oval hamper, 24 x 16 in', 24, 16, 26, 0, { kind: 'lidded', handle: 'none' }], ['square tote with rope handles, 14 in', 18, 14, 12, 0, { kind: 'tote' }]], build: basket }),
  fam({ cat: 'interior/accessories', title: 'Generic desk organiser set', desc: (v) => `Desk set of ${v.tray ? 'a lipped tray with ' : ''}${v.parts.map((p) => p === 'cup' ? 'a pen cup with pens' : p === 'rack' ? 'a sloped letter rack with letters' : p === 'drawers' ? 'a three-drawer unit with knobs' : 'a notepad block').join(', ')}.`,
    vs: [['pen cup, 3 in', 3.6, 3.6, 6, 0, { parts: ['cup'] }], ['cup and pad on tray, 8 in', 8, 5, 6, 0, { parts: ['cup', 'pad'], tray: true }], ['cup and letter rack on tray, 10 in', 10, 5, 6, 0, { parts: ['cup', 'rack'], tray: true }], ['cup, rack and pad on tray, 14 in', 14, 6, 6, 0, { parts: ['cup', 'rack', 'pad'], tray: true }], ['drawer unit and cup, 10 in', 10, 6, 7, 0, { parts: ['drawers', 'cup'] }], ['full set on tray, 18 in', 18, 7, 7, 0, { parts: ['cup', 'rack', 'drawers', 'pad'], tray: true }]], build: organiser }),
  fam({ cat: 'interior/accessories', title: 'Generic apothecary jar set', desc: (v) => `${v.jars.length} glass jar${v.jars.length > 1 ? 's' : ''} drawn as ribs and rings with a lid, knob and label plate, filled with ${v.jars.map((j) => j[2]).filter((c, i, ar) => ar.indexOf(c) === i).join(' and ')}${v.tray ? ', on a lipped tray' : ''}${v.foot ? ', on a pedestal foot' : ''}.`,
    vs: [['single, 6 in, cotton balls', 4.5, 4.5, 6, 0, { jars: [[6, 4, 'cotton']] }], ['single, 10 in, sugar cubes', 5.5, 5.5, 10, 0, { jars: [[10, 5, 'cubes']] }], ['pair, 8 and 10 in, shells', 11, 5.5, 10, 0, { jars: [[8, 4.5, 'shells'], [10, 4.5, 'shells']] }], ['trio on tray, 6 8 10 in, pebbles', 15, 6, 10.7, 0, { jars: [[5.4, 4, 'pebbles'], [7.4, 4.2, 'pebbles'], [9.4, 4.4, 'pebbles']], tray: true }], ['tall trio on tray, 10 12 14 in', 17, 7, 14.7, 0, { jars: [[9.4, 4.6, 'cotton'], [11.4, 4.8, 'salts'], [13.4, 5, 'cubes']], tray: true }], ['footed candy jar, 9 in', 6.5, 6.5, 9, 0, { jars: [[9, 5.5, 'cotton']], foot: true }], ['quartet on tray, 5 7 7 5 in', 17, 6, 7.7, 0, { jars: [[4.4, 3.4, 'pebbles'], [6.4, 3.8, 'cubes'], [6.4, 3.8, 'shells'], [4.4, 3.4, 'cotton']], tray: true }]], build: jars }),
  // ---------------------------------------------------------------- finishes (27)
  fam({ cat: 'interior/finishes', title: 'Generic applied moulding wall frames', desc: (v) => `Wall section with a skirting, a stepped crown${v.rail ? ', a chair rail' : ''} and ${(v.rows || 0) * v.nx}${v.dado ? ' + ' + v.nx : ''} applied two-layer moulding frames${v.corners ? ' with corner blocks' : ''}.`,
    vs: [['three frames over a dado rail, 96 x 96 in', 96, 1.8, 96, 0, { nx: 3, rows: 1, rail: 34, dado: true }], ['two tall frames, 60 x 96 in', 60, 2, 96, 0, { nx: 2, rows: 1 }], ['four frames and rail, 120 x 96 in', 120, 2, 96, 0, { nx: 4, rows: 1, rail: 34, dado: true }], ['one large frame with corner blocks, 48 x 96 in', 48, 2, 96, 0, { nx: 1, rows: 1, corners: true }], ['two rows of three frames, 96 x 108 in', 96, 2, 108, 0, { nx: 3, rows: 2 }], ['dado panels under a rail, 96 x 48 in', 96, 2, 48, 0, { nx: 3, rows: 0, rail: 34, dado: true }], ['three frames with corner blocks, 84 x 96 in', 84, 2, 96, 0, { nx: 3, rows: 1, corners: true }]], build: mouldFrames }),
  fam({ cat: 'interior/finishes', title: 'Generic reeded and fluted wall cladding', desc: (v) => `Wall cladding of vertical half-round ${v.fr > 12 ? 'flutes' : 'reeds'} on a backing board${v.trim ? ' with a plinth and a stepped cornice' : ''}${v.arch ? ' under an arched top band' : ''}.`,
    vs: [['reeded, 24 x 48 in', 24, 1.5, 48, 0, { fr: 6, sp: 18 }], ['reeded, 24 x 96 in', 24, 1.5, 96, 0, { fr: 6, sp: 18 }], ['wide flutes, 48 x 96 in', 48, 2, 96, 0, { fr: 22, sp: 52 }], ['reeded, 48 x 96 in', 48, 1.5, 96, 0, { fr: 7, sp: 20 }], ['fluted with plinth and cornice, 72 x 96 in', 72, 2.5, 96, 0, { fr: 20, sp: 48, trim: true }], ['reeded with plinth and cornice, 96 x 96 in', 96, 2, 96, 0, { fr: 8, sp: 22, trim: true }], ['arched top, fluted, 36 x 96 in', 36, 2, 96, 0, { fr: 18, sp: 44, arch: 8 }]], build: fluted }),
  fam({ cat: 'interior/finishes', title: 'Generic glass block wall section', desc: (v) => `Wall of ${v.nx * v.ny} glass blocks with a raised face panel${v.ribs ? ' and ' + (v.ribs === 'cross' ? 'cross' : 'vertical') + ' ribs' : ''} and mortar joints${v.frame ? ', in a timber frame' + (v.sill ? ' with a sill' : '') : ''}.`,
    vs: [gb('three by three, 6 in blocks', 3, 3, 6, null, false), gb('four by four, 8 in blocks', 4, 4, 8, null, false), gb('four by four, 8 in, ribbed', 4, 4, 8, 'vert', false), gb('five by three, 8 in, ribbed, framed', 5, 3, 8, 'vert', true), gb('six by four, 6 in, ribbed', 6, 4, 6, 'vert', false), gb('three by six column, 8 in, framed', 3, 6, 8, null, true), gb('six by six, 8 in, cross ribbed, framed with sill', 6, 6, 8, 'cross', true, true)], build: glassBlock }),
  fam({ cat: 'interior/finishes', title: 'Generic linear wall fireplace', desc: (v) => `Wall-hung surround${v.hearth ? ' on a floating hearth bench' : ''} with a firebox opening, a glass frame, a burner trough with stone media and flame tongues${v.kind === 'tv' ? ', with a framed recess panel above' : v.kind === 'shelves' ? ' and side shelves' : ''}.`,
    vs: [['plain, 36 in', 36, 10, 26, 30, { kind: 'plain', sw: 5, fh: 26 }], ['plain, 48 in, wall-hung', 48, 10, 28, 30, { kind: 'plain', sw: 6, fh: 28 }], ['plain, 60 in', 60, 11, 30, 28, { kind: 'plain', sw: 7, fh: 30 }], ['with floating hearth, 60 in', 60, 14, 46, 0, { kind: 'plain', sw: 7, fh: 30, hearth: 16 }], ['with recess panel above, 72 in', 72, 12, 84, 0, { kind: 'tv', sw: 9, fh: 32, hearth: 16 }], ['with side shelves, 108 in', 108, 12, 56, 20, { kind: 'shelves', sw: 24, fh: 30 }]], build: linFire }),
];
