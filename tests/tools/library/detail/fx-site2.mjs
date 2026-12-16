/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-site2.mjs - real 3D and plan for site items that were published as plain boxes (R9 fix, 2026-12-16): site hoarding, construction gates,
 * covered walkway, culvert headwall, curbs and gutters, inlets, canopies, cycle stand, decks, drive-through canopy, dumpster enclosure,
 * exterior stair, flagpole, fountains, garden gate, glazed vestibule, gravel parking, guard booth, hedges, accessible ramp, wayfinding totem,
 * emergency entrance canopy and rooftop helipad. One builder per type, sized from the body box (a.W, a.D, a.H); names give the variants.
 * All geometry is original (boxes, tubes, ellipsoids, lathes and extrusions). mm, z up, plan front at -Y, back at y = 0.
 */
const TAU = Math.PI * 2, mn = Math.min, mx = Math.max;

/* ---------- helpers ---------- */
function vol(tris) { let v = 0; for (const [p, q, r] of tris) v += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6; return v; }
function orient(tris) { return vol(tris) < 0 ? tris.map(([p, q, r]) => [p, r, q]) : tris; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Extrude a convex outline [[u,v],…] along an axis: z -> (x,y), y -> (x,z), x -> (y,z); from c0 to c1. */
function extr(a, poly, axis, c0, c1) {
  const m = (u, v, w) => (axis === 'z' ? [u, v, w] : axis === 'y' ? [u, w, v] : [w, u, v]);
  const n = poly.length, t = [];
  for (let i = 1; i < n - 1; i++) t.push([m(...poly[0], c0), m(...poly[i + 1], c0), m(...poly[i], c0)], [m(...poly[0], c1), m(...poly[i], c1), m(...poly[i + 1], c1)]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; t.push([m(...p, c0), m(...q, c0), m(...q, c1)], [m(...p, c0), m(...q, c1), m(...p, c1)]); }
  return a.add(orient(t));
}
/** A convex plan outline [[x,y],…] from zb up to a top that follows zt(x,y) (a sloped top). */
function wedge(a, poly, zb, zt) {
  const n = poly.length, t = [], B = poly.map((p) => [p[0], p[1], zb]), T = poly.map((p) => [p[0], p[1], zt(p[0], p[1])]);
  for (let i = 1; i < n - 1; i++) t.push([B[0], B[i], B[i + 1]], [T[0], T[i], T[i + 1]]);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push([B[i], B[j], T[j]], [B[i], T[j], T[i]]); }
  return a.add(orient(t));
}
/** Revolve a profile [[r,h],…] around a vertical (z) or y axis through (c1,c2). Closed profile = a solid. */
function lathe(a, axis, c1, c2, prof, n = 28, a0 = 0, a1 = TAU) {
  const P = (r, h, th) => (axis === 'z' ? [c1 + r * Math.cos(th), c2 + r * Math.sin(th), h] : [c1 + r * Math.cos(th), h, c2 + r * Math.sin(th)]);
  const t = [], m = prof.length;
  for (let i = 0; i < m; i++) {
    const p = prof[i], q = prof[(i + 1) % m];
    for (let k = 0; k < n; k++) {
      const t0 = a0 + ((a1 - a0) * k) / n, t1 = a0 + ((a1 - a0) * (k + 1)) / n;
      const A = P(p[0], p[1], t0), B = P(q[0], q[1], t0), C = P(q[0], q[1], t1), D = P(p[0], p[1], t1);
      for (const tr of [[A, B, C], [A, C, D]]) {
        const u = [tr[1][0] - tr[0][0], tr[1][1] - tr[0][1], tr[1][2] - tr[0][2]], v = [tr[2][0] - tr[0][0], tr[2][1] - tr[0][1], tr[2][2] - tr[0][2]];
        if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-6) t.push(tr);
      }
    }
  }
  return a.add(a1 - a0 >= TAU - 1e-6 ? orient(t) : t);
}
/** A rod through points: short straight tubes plus round joints (no twist at the bends). */
function rod(a, pts, r, seg = 8) {
  for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], seg);
  for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], r, r, r, seg, 5);
}
/** A rectangular glazed frame in the XZ plane (axis x) or the YZ plane (axis y) with a glass pane: p0..p1 across, z0..z1 up, c0..c1 depth. */
function gframe(a, axis, p0, p1, z0, z1, c0, c1, t, glass = true) {
  if (axis === 'x') a.frame(p0, z0, p1, z1, c0, c1, t);
  else a.box(c0, p0, z0, c1, p0 + t, z1).box(c0, p1 - t, z0, c1, p1, z1).box(c0, p0 + t, z1 - t, c1, p1 - t, z1).box(c0, p0 + t, z0, c1, p1 - t, z0 + t);
  if (!glass) return;
  const mid = (c0 + c1) / 2;
  if (axis === 'x') a.box(p0 + t, mid - 4, z0 + t, p1 - t, mid + 4, z1 - t); else a.box(mid - 4, p0 + t, z0 + t, mid + 4, p1 - t, z1 - t);
}
function num(name, re, d) { const m = re.exec(name); return m ? parseFloat(m[1]) : d; }
function screw(a, x, y, z, r = 6, h = 4, dir = 'y-') { // a screw head on a face
  if (dir === 'y-') a.ycyl(y - h, y, x, z, r, 6); else if (dir === 'y+') a.ycyl(y, y + h, x, z, r, 6); else a.cyl(x, y, z, z + h, r, 6);
}

/* ---------- construction site hoarding ---------- */
function hoarding(a) {
  const { X0, X1, YF, YB, W, H } = a, yw = YF + 150, t = 18;
  const nS = Math.max(1, Math.round(W / 2500)), sp = (W - 160) / nS, px = (i) => X0 + 80 + i * sp;
  a.box(X0, yw - 25, 0, X1, yw + t, 150);                       // kicker board
  a.box(X0, yw - 25, H - 90, X1, yw + t + 60, H);               // top rail
  const zs0 = 150, zs1 = H - 90, rows = zs1 - zs0 > 2600 ? 2 : 1, rh = (zs1 - zs0) / rows, nSh = Math.ceil(W / 1220), sw = W / nSh;
  for (let r = 0; r < rows; r++) for (let i = 0; i < nSh; i++) {
    const x0 = X0 + i * sw + 3, x1 = X0 + (i + 1) * sw - 3, z0 = zs0 + r * rh + 3, z1 = zs0 + (r + 1) * rh - 3;
    a.box(x0, yw, z0, x1, yw + t, z1);
    for (const fx of [0.12, 0.5, 0.88]) for (const fz of [0.1, 0.5, 0.9]) screw(a, x0 + (x1 - x0) * fx, yw, z0 + (z1 - z0) * fz, 7, 4);
    if (r === 0) a.line(x0 - 3, yw, x0 - 3, yw + t, 'EQUIP-DETAIL');
  }
  for (const z of [650, zs0 + rh, H - 420]) a.box(X0, yw + t, z, X1, yw + t + 45, z + 70);   // battens behind
  for (let i = 0; i <= nS; i++) {
    const x = px(i);
    a.box(x - 50, yw + t, 0, x + 50, yw + t + 100, H - 90);     // post
    a.tube([[x, yw + t + 100, H * 0.78], [x, YB - 70, 40]], [34, 34], 8);   // raking brace
    a.box(mx(X0, x - 110), YB - 260, 0, mn(X1, x + 110), YB - 40, 45);          // brace shoe
    a.rect(x - 50, yw + t, x + 50, yw + t + 100); a.line(x, yw + t + 100, x, YB - 70, 'EQUIP-DETAIL'); a.rect(mx(X0, x - 110), YB - 260, mn(X1, x + 110), YB - 40, 'EQUIP-HIDDEN');
  }
  for (let k = 0; k < Math.max(1, Math.round(W / 5000)); k++) { const x = X0 + (W * (k + 0.5)) / Math.max(1, Math.round(W / 5000)); a.box(x - 300, yw - 31, H * 0.62, x + 300, yw - 25, H * 0.62 + 400); }  // notice board
  a.rect(X0, yw, X1, yw + t);
  a.log('Added the plywood sheets with joints and screws, kicker board, top rail, posts, battens and raking braces with shoes (plan and 3D).');
}

/* ---------- cantilever sliding gate ---------- */
function sliding(a, name) {
  const { X0, X1, YF, W, H } = a, op = num(name, /(\d+(?:\.\d+)?) m opening/, 5) * 1000, yc = YF + 120;
  const lx0 = X0 + 170, lx1 = X1 - 20, zb = 170, zt = H - 140;
  a.box(X0, yc - 25, 0, X1, yc + 25, 25);                                 // floor track
  a.box(X0, yc - 70, 0, X0 + 140, yc + 70, H); a.box(X0 + 140, yc - 40, zb - 20, X0 + 190, yc + 40, zb + 200);   // latch post + catch
  a.box(lx0, yc - 55, zb, lx1, yc + 55, zb + 160);                         // bottom (cantilever) beam
  a.box(lx0, yc - 30, zt - 70, lx1, yc + 30, zt);                          // top rail
  a.box(lx0, yc - 22, zb + 160 + (zt - zb - 230) * 0.5 - 20, lx1, yc + 22, zb + 160 + (zt - zb - 230) * 0.5 + 20);   // mid rail
  const nSec = Math.max(2, Math.round((lx1 - lx0) / 2500)), sl = (lx1 - lx0) / nSec;
  for (let s = 0; s <= nSec; s++) a.box(lx0 + s * sl - (s === nSec ? 45 : 0), yc - 28, zb + 160, lx0 + s * sl + (s === nSec ? 0 : 45), yc + 28, zt - 70);   // stiles
  for (let s = 0; s < nSec; s++) a.tube([[lx0 + s * sl + 45, yc + 30, zb + 160], [lx0 + (s + 1) * sl - 45, yc + 30, zt - 70]], [13, 13], 6);
  const nB = Math.floor((lx1 - lx0) / 140);
  for (let i = 1; i < nB; i++) { const x = lx0 + (i * (lx1 - lx0)) / nB; a.box(x - 10, yc - 10, zb + 160, x + 10, yc + 10, zt - 70); }
  const g1 = X0 + op + 90, g2 = X0 + op + (W - op) * 0.72;
  for (const g of [g1, g2]) {
    a.box(g - 90, yc + 40, 0, g + 90, yc + 185, H - 300); a.box(g - 100, yc + 35, H - 300, g + 100, yc + 195, H - 260);    // guide post + cap
    for (const sx of [-1, 1]) a.box(g + sx * 70 - 20, yc - 95, 0, g + sx * 70 + 20, yc + 40, zb + 250);                // cheeks
    a.cyl(g, yc - 62, zb - 20, zb + 180, 32, 12); a.cyl(g, yc + 62, zb - 20, zb + 180, 28, 10);                         // roller pair
    a.cyl(g - 30, yc - 30, zb + 160, zb + 260, 16, 8);                                                                  // top roller
    a.rect(g - 90, yc + 40, g + 90, yc + 185); a.rect(g - 90, yc - 95, g + 90, yc + 40, 'EQUIP-HIDDEN'); a.circ(g, yc - 62, 32, 'EQUIP-DETAIL');
  }
  a.box(g1 + 100, yc + 190, 400, g1 + 400, yc + 205, 900);               // drive unit plate on the first guide post
  a.box(X1 - 80, yc - 60, 0, X1, yc + 60, 450);                           // end stop
  a.rect(lx0, yc - 55, lx1, yc + 55); a.rect(X0, yc - 70, X0 + 140, yc + 70); a.rect(X0, yc - 25, X1, yc + 25, 'EQUIP-DETAIL'); a.rect(X1 - 80, yc - 60, X1, yc + 60, 'EQUIP-HIDDEN');
  a.line(X0 + 300, yc - 160, X0 + op - 300, yc - 160, 'EQUIP-SWING'); a.line(X0 + op - 300, yc - 160, X0 + op - 480, yc - 220, 'EQUIP-SWING'); a.line(X0 + op - 300, yc - 160, X0 + op - 480, yc - 100, 'EQUIP-SWING');
  a.log('Added the cantilever leaf with bottom beam, bars and braces, the latch post, two roller guide posts, the floor track and the end stop (plan and 3D).');
}

/* ---------- double-leaf swing gate ---------- */
function swing(a) {
  const { X0, X1, YF, YB, W, H, cy } = a, pw = 200, zb = 160, zt = H - 140, lw = (W - 2 * pw - 60) / 2;
  for (const [x0, x1] of [[X0, X0 + pw], [X1 - pw, X1]]) {
    a.box(x0, YF, 0, x1, YB, 70); a.box(x0 + 20, cy - 100, 70, x1 - 20, cy + 100, H - 60); a.ell((x0 + x1) / 2, cy, H - 60, 100, 100, 60, 12, 6);
    a.rect(x0, cy - 100, x1, cy + 100); a.rect(x0, YF, x1, YB, 'EQUIP-HIDDEN');
  }
  const leaves = [{ a: X0 + pw + 10, b: X0 + pw + 10 + lw, h: 'L' }, { a: X1 - pw - 10 - lw, b: X1 - pw - 10, h: 'R' }];
  for (const L of leaves) {
    const { a: la, b: lb } = L, hx = L.h === 'L' ? la : lb, ex = L.h === 'L' ? lb : la;
    a.box(la, cy - 20, zb, lb, cy + 20, zb + 60); a.box(la, cy - 20, zt - 60, lb, cy + 20, zt);       // bottom, top rails
    a.box(la, cy - 20, zb, la + 55, cy + 20, zt); a.box(lb - 55, cy - 20, zb, lb, cy + 20, zt);        // stiles
    a.box(la + 55, cy - 15, (zb + zt) / 2 - 25, lb - 55, cy + 15, (zb + zt) / 2 + 25);                 // mid rail
    const nB = Math.floor((lb - la - 110) / 115);
    for (let i = 0; i <= nB; i++) { const x = la + 55 + 57 + (i * (lb - la - 114)) / nB; a.box(x - 11, cy - 11, zb + 60, x + 11, cy + 11, zt - 60); }
    a.tube([[hx + (L.h === 'L' ? 55 : -55), cy + 18, zb + 60], [ex + (L.h === 'L' ? -55 : 55), cy + 18, zt - 60]], [14, 14], 8);   // diagonal brace
    for (const z of [zb + 280, zt - 280]) {                                                              // hinge straps
      a.box(L.h === 'L' ? hx - 10 : hx - 350 + 10, cy - 26, z - 35, L.h === 'L' ? hx + 350 : hx + 10, cy - 20, z + 35);
      a.cyl(L.h === 'L' ? hx - 12 : hx + 12, cy - 4, z - 55, z + 55, 14, 10);
    }
    a.rect(la, cy - 20, lb, cy + 20); a.line(hx, cy, hx, YF - lw, 'EQUIP-SWING'); a.arc(hx, cy, lw, L.h === 'L' ? 270 : 180, L.h === 'L' ? 360 : 270);
    a.circ(hx, cy, 14, 'EQUIP-DETAIL');
  }
  const mx_ = a.cx;
  a.cyl(mx_ + 30, cy - 40, 0, 420, 11, 8); a.box(mx_ + 18, cy - 30, 380, mx_ + 90, cy - 14, 420);                  // centre drop bolt
  for (let i = 0; i < 5; i++) a.ell(mx_ - 40 + i * 20, cy - 34, 1000 - (i % 2) * 14, 16, 5, i % 2 ? 9 : 14, 8, 5);     // chain latch
  a.box(mx_ + 30, cy - 38, 1010, mx_ + 60, cy - 28, 1060); a.circ(mx_ + 30, cy - 40, 11, 'EQUIP-DETAIL');
  a.clear('gate swing', X0, YF - lw, X1, YF, 80);
  a.log('Added two posts on footings with caps, two framed leaves with bars, diagonal braces, hinge straps, a drop bolt and a chain latch; plan shows both swings.');
}

/* ---------- covered walkway ---------- */
function walkway(a) {
  const { X0, X1, YF, YB, W, D, H } = a, sl = 90, ys = [], nSt = Math.max(2, Math.round(D / 3000) + 1);
  for (let i = 0; i < nSt; i++) ys.push(YF + 110 + (i * (D - 220)) / (nSt - 1));
  a.box(X0, YF, 0, X1, YB, sl); a.box(X0, YF, 0, X0 + 40, YB, sl + 60); a.box(X1 - 40, YF, 0, X1, YB, sl + 60);       // slab with edge kerbs
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN');
  const bz = H - 360;
  for (const y of ys) {
    for (const [x, s] of [[X0 + 120, 1], [X1 - 120, -1]]) {
      a.box(x - 60, y - 60, sl + 60, x + 60, y + 60, bz);
      a.box(x - 110, y - 110, sl + 60, x + 110, y + 110, sl + 72);
      for (const dx of [-80, 80]) for (const dy of [-80, 80]) a.cyl(x + dx, y + dy, sl + 72, sl + 92, 8, 6);
      a.tube([[x + s * 60, y, bz - 460], [x + s * 520, y, bz]], [24, 24], 8);                                           // knee brace
      a.rect(x - 60, y - 60, x + 60, y + 60); a.rect(x - 110, y - 110, x + 110, y + 110, 'EQUIP-HIDDEN');
    }
    a.box(X0, y - 60, bz, X1, y + 60, bz + 150); a.line(X0, y, X1, y, 'EQUIP-DETAIL');                              // cross beam
  }
  a.box(X0, YF, bz, X0 + 110, YB, bz + 150); a.box(X1 - 110, YF, bz, X1, YB, bz + 150);                             // edge beams
  a.box(X0, YF, bz + 150, X1, YB, bz + 195);                                                                        // roof deck
  for (let x = X0 + 60; x < X1 - 30; x += 120) a.box(x, YF, bz + 195, x + 55, YB, bz + 225);                       // roof ribs
  for (const [gx, s] of [[X0, 1], [X1 - 110, 1]]) { a.box(gx, YF, bz + 150, gx + 110, YB, bz + 165); a.box(gx + (gx === X0 ? 0 : 100), YF, bz + 165, gx + (gx === X0 ? 10 : 110), YB, bz + 260); }   // gutters
  a.box(X0 + 10, YF, bz + 165, X0 + 14, YB, bz + 170);
  for (const [x, y] of [[X0 + 120, YF + 380], [X1 - 120, YB - 380]]) { a.cyl(x + (x < a.cx ? 100 : -100), y, sl, bz + 150, 30, 10); a.circ(x + (x < a.cx ? 100 : -100), y, 30, 'EQUIP-DETAIL'); }   // down pipes
  a.box(a.cx - 50, YF + 100, bz - 30, a.cx + 50, YB - 100, bz);                                                    // light run
  a.rect(X0, YF, X1, YB); a.line(X0 + 110, YF, X0 + 110, YB, 'EQUIP-DETAIL'); a.line(X1 - 110, YF, X1 - 110, YB, 'EQUIP-DETAIL');
  a.log('Added the slab with kerbs, steel posts on base plates every 3 m, cross and edge beams, knee braces, the ribbed roof deck, gutters, down pipes and a light run (plan and 3D).');
}

/* ---------- culvert headwall ---------- */
function holedWall(a, x0, x1, z0, z1, y0, y1, cx, cz, r, n = 40) {
  const P = [], B = [], S = [];
  for (let k = 0; k < n; k++) {
    const th = (TAU * k) / n, dx = Math.cos(th), dz = Math.sin(th);
    const tx = dx > 1e-9 ? (x1 - cx) / dx : dx < -1e-9 ? (x0 - cx) / dx : 1e9, tz = dz > 1e-9 ? (z1 - cz) / dz : dz < -1e-9 ? (z0 - cz) / dz : 1e9;
    let s, side; if (tx < tz) { s = tx; side = dx > 0 ? 1 : 3; } else { s = tz; side = dz > 0 ? 2 : 0; }
    P.push([cx + r * dx, cz + r * dz]); B.push([cx + s * dx, cz + s * dz]); S.push(side);
  }
  const corner = (s1, s2) => [s1 === 1 || s2 === 1 ? x1 : x0, s1 === 2 || s2 === 2 ? z1 : z0];
  const flat = [];
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n;
    flat.push([P[k], P[k2], B[k2]], [P[k], B[k2], B[k]]);
    if (S[k] !== S[k2]) flat.push([P[k], B[k2], corner(S[k], S[k2])], [P[k], corner(S[k], S[k2]), B[k]]);
  }
  const emit = (tr, y, ny) => {
    const [p, q, r_] = tr.map((v) => [v[0], y, v[1]]);
    const c = (q[2] - p[2]) * (r_[0] - p[0]) - (q[0] - p[0]) * (r_[2] - p[2]);
    a.t.push(c * ny > 0 ? [p, q, r_] : [p, r_, q]);
  };
  for (const tr of flat) { emit(tr, y0, -1); emit(tr, y1, 1); }
  const quad = (p, q, r_, s, nrm) => { for (const tr of [[p, q, r_], [p, r_, s]]) { const u = [tr[1][0] - tr[0][0], tr[1][1] - tr[0][1], tr[1][2] - tr[0][2]], v = [tr[2][0] - tr[0][0], tr[2][1] - tr[0][1], tr[2][2] - tr[0][2]]; const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; a.t.push(c[0] * nrm[0] + c[1] * nrm[1] + c[2] * nrm[2] > 0 ? tr : [tr[0], tr[2], tr[1]]); } };
  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]); quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]); quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
}
function culvert(a, name) {
  const { X0, X1, YF, YB, W, H, cx } = a, d = num(name, /(\d+) mm pipe/, 900), r = d / 2, cz = 200 + r, wx = W / 2 - 300, yA = YF + 300;
  a.box(X0, YF, 0, X1, YB, 200);                                                                                          // apron slab
  holedWall(a, cx - wx, cx + wx, 200, H - 100, yA, yA + 300, cx, cz, r);
  a.box(cx - wx - 40, yA - 20, H - 100, cx + wx + 40, yA + 320, H);                                                       // coping
  lathe(a, 'y', cx, cz, [[r - 70, YF], [r, YF], [r, yA + 300], [r - 70, yA + 300]], 36);                                  // pipe barrel
  lathe(a, 'y', cx, cz, [[r - 70, YF], [r + 35, YF], [r + 35, YF + 70], [r - 70, YF + 70]], 36);                          // socket rim
  const topFn = (y) => H - ((H - 450) * mn(1, mx(0, (y - yA) / (YB - yA))));
  for (const s of [-1, 1]) {
    const q = [[cx + s * wx, yA], [cx + s * (W / 2), yA + 120], [cx + s * (W / 2), YB], [cx + s * wx, yA + 300]];
    wedge(a, s > 0 ? q : q.slice().reverse(), 200, (x, y) => topFn(y));
  }
  const rnd = rng(7);                                                                                                       // rip-rap on the apron
  for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1, x = cx + s * (r + 160 + rnd() * (W / 2 - r - 260)), rz = 45 + rnd() * 35, ry = 55 + rnd() * 40, y = YF + ry + 4 + rnd() * (230 - ry); a.ell(x, y, 200 + rz * 0.6, 70 + rnd() * 60, ry, rz, 8, 5); }
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.rect(cx - wx, yA, cx + wx, yA + 300);
  for (const s of [-1, 1]) a.poly([[cx + s * wx, yA], [cx + s * W / 2, yA + 120], [cx + s * W / 2, YB], [cx + s * wx, yA + 300]]);
  a.line(cx - r, YF, cx - r, yA); a.line(cx + r, YF, cx + r, yA); a.line(cx - r + 70, YF, cx - r + 70, yA, 'EQUIP-DETAIL'); a.line(cx + r - 70, YF, cx + r - 70, yA, 'EQUIP-DETAIL');
  a.line(cx, YF - 200, cx, YF + 300, 'EQUIP-SWING');
  a.log('Added the apron slab, the headwall with a true round pipe opening and coping, the pipe barrel with a socket rim, splayed wing walls stepping down and rip-rap (plan and 3D).');
}

/* ---------- curbs, gutters and profiles ---------- */
function bevelTop(x0, x1, zt, rr, steps = 8, side = 'both') { // top edge points of a rounded-corner block (x0..x1) as [u,v] going left-to-right
  const pts = [];
  if (side !== 'right') for (let k = 0; k <= steps; k++) { const t = (Math.PI / 2) * (k / steps); pts.push([x0 + rr - Math.cos(t) * rr, zt - rr + Math.sin(t) * rr]); }
  if (side !== 'left') for (let k = 0; k <= steps; k++) { const t = (Math.PI / 2) * (k / steps); pts.push([x1 - rr + Math.sin(t) * rr, zt - rr + Math.cos(t) * rr]); }
  return pts;
}
function curbGutterSection(a) {
  const { X0, X1, YF, YB, W, H } = a, units = 4, jg = 6, ux = (W - 12 - jg * (units - 1)) / units;
  for (let u = 0; u < units; u++) {
    const x0 = X0 + u * (ux + jg) + (u >= units / 2 ? 6 : 0), x1 = x0 + ux;
    const pan = [[YF, 0], [YB - 150, 0], [YB - 150, 50], [YF, 100]];
    extr(a, pan, 'x', x0, x1);
    const prof = [[YB - 150, 0], [YB, 0], [YB, H]];
    const rr = 40; prof.push([YB - 150 + rr, H]); for (let k = 1; k <= 10; k++) { const t = (Math.PI / 2) * (k / 10); prof.push([YB - 150 + rr - Math.sin(t) * rr, H - rr + Math.cos(t) * rr]); }
    extr(a, prof, 'x', x0, x1);
    for (let y = YF + 40; y < YB - 160; y += 55) { const zp = 100 - 50 * ((y - YF) / (a.D - 150)); a.box(x0 + 2, y, zp, x1 - 2, y + 6, zp + 3); }   // broom finish
    a.line(x0, YF, x0, YB, 'EQUIP-DETAIL');
  }
  for (const x of [X0 + W / 2]) for (const z of [30, 120]) a.xcyl(x - 160, x + 160, YF + (YB - YF) * 0.55, z, 8, 6);       // dowels across the expansion joint
  a.rect(X0, YF, X1, YB); a.line(X0, YB - 150, X1, YB - 150); a.line(X0, YB - 150 + 40, X1, YB - 150 + 40, 'EQUIP-DETAIL');
  for (let u = 1; u < units; u++) { const x = X0 + u * (ux + jg) - jg / 2 + (u >= units / 2 ? 6 : 0); a.line(x, YF, x, YB, u === units / 2 ? 'EQUIP' : 'EQUIP-DETAIL'); }
  a.log('Added the sloped gutter pan with a broom finish, the rounded curb face, four pour units with joints and expansion-joint dowels (plan and 3D).');
}
function kerbChannel(a) { // UK kerb and channel in section, extruded along the run
  const { X0, X1, YF, YB, W, D, H } = a, units = 2, jg = 6, uy = (D - jg * (units - 1)) / units, cx = a.cx;
  const kx0 = X0 + W * 0.5, kx1 = kx0 + 150, ch0 = X0, ch1 = kx0;
  for (let u = 0; u < units; u++) {
    const y0 = YF + u * (uy + jg), y1 = y0 + uy;
    extr(a, [[X0, 0], [X1, 0], [X1, 100], [X0, 100]], 'y', y0, y1);                                                     // concrete bed
    extr(a, [[kx1, 100], [X1, 100], [kx1, 190]], 'y', y0, y1);                                                         // haunching behind the kerb
    const ch = [[ch0, 100], [ch1, 100], [ch1, 138], [ch0, 164]]; extr(a, ch, 'y', y0, y1);                              // channel with a fall
    const kp = [[kx0, 110], [kx1, 110], [kx1, H - 30], [kx1 - 30, H]];
    for (let k = 0; k <= 8; k++) { const t = (Math.PI / 2) * (k / 8); kp.push([kx0 + 40 - Math.sin(t) * 40, H - 40 + Math.cos(t) * 40]); }
    extr(a, kp, 'y', y0, y1);
    for (let i = 0; i < 6; i++) a.box(kx0 - 2, y0 + 40 + i * ((uy - 80) / 5) - 4, 160, kx0, y0 + 40 + i * ((uy - 80) / 5) + 4, 270);       // chiselled face ribs
    const zc = (x) => 164 - 26 * ((x - ch0) / (ch1 - ch0));
    for (let i = 0; i < 8; i++) { const yy = y0 + 30 + i * ((uy - 60) / 7); extr(a, [[ch0 + 4, zc(ch0 + 4)], [ch1 - 4, zc(ch1 - 4)], [ch1 - 4, zc(ch1 - 4) + 4], [ch0 + 4, zc(ch0 + 4) + 4]], 'y', yy - 4, yy + 4); }   // tooled channel lines
    a.box(kx0 - 1, y0, 100, kx1 + 1, y1, 112);                                                                          // mortar bed
  }
  for (const z of [40, 85]) for (const x of [X0 + 90, kx0 + 75, X1 - 80]) a.ycyl(YF + uy - 70, YF + uy + jg + 70, x, z, 7, 6);   // dowels
  a.rect(ch0, YF, ch1, YB); a.rect(kx0, YF, kx1, YB); a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.line(ch0, YF + uy + jg / 2, kx1, YF + uy + jg / 2);
  a.line(kx0 + 40, YF, kx0 + 40, YB, 'EQUIP-DETAIL');
  a.log('Added the bed and haunching, the channel with a fall, the kerb with a bullnose and chiselled face, mortar joints and dowels (section extruded along the run, plan and 3D).');
}
function kerbVertical(a) { // vertical kerb, 150 face: two units with bullnose and rounded back
  const { X0, X1, YF, YB, W, D, H } = a, units = 2, jg = 6, uy = (D - jg) / units;
  for (let u = 0; u < units; u++) {
    const y0 = YF + u * (uy + jg), y1 = y0 + uy;
    const pr = [[X0, 0], [X1, 0], [X1, H - 45]];
    for (let k = 1; k <= 8; k++) { const t = (Math.PI / 2) * (k / 8); pr.push([X1 - 45 + Math.cos(t) * 45, H - 45 + Math.sin(t) * 45]); }
    pr.push([X0 + 20, H], [X0, H - 20]);
    extr(a, pr, 'y', y0, y1);
    for (let i = 0; i < 9; i++) a.box(X1, y0 + 30 + i * ((uy - 60) / 8) - 3, 130, X1 + 3, y0 + 30 + i * ((uy - 60) / 8) + 3, H - 70);   // tooled face ribs
    for (let i = 0; i < 9; i++) a.box(X0 - 3, y0 + 30 + i * ((uy - 60) / 8) - 3, 60, X0, y0 + 30 + i * ((uy - 60) / 8) + 3, H - 70);
    a.ycyl(y0 + uy * 0.5 - 40, y0 + uy * 0.5 + 40, a.cx, H * 0.45, 12, 8);                                                // lifting hole plug
  }
  for (const z of [80, 200]) a.ycyl(YF + uy - 90, YF + uy + jg + 90, a.cx, z, 6, 6);
  a.rect(X0, YF, X1, YB); a.line(X0, YF + uy + jg / 2, X1, YF + uy + jg / 2); a.line(X1 - 45, YF, X1 - 45, YB, 'EQUIP-DETAIL'); a.line(X0 + 20, YF, X0 + 20, YB, 'EQUIP-DETAIL');
  a.log('Added two kerb units with a bullnose, chiselled faces, lifting-hole plugs, a mortar joint and dowels (section extruded along the run, plan and 3D).');
}

/* ---------- curb inlet ---------- */
function curbInlet(a) {
  const { X0, X1, YF, YB, W, D, H } = a, t = 90, gz = 130;
  a.box(X0, YF, 0, X1, YB, 60);                                                                                              // floor
  a.box(X0, YF, 60, X0 + t, YB, gz); a.box(X1 - t, YF, 60, X1, YB, gz); a.box(X0 + t, YF, 60, X1 - t, YF + t, gz);            // pit walls
  a.box(X0 + t, YB - 330, 60, X1 - t, YB - 250, 200);                                                                          // wall between the pit and the throat
  a.box(X0, YB - 330, 60, X1, YB, 90);
  a.box(X0, YB - 250, 60, X0 + 100, YB, H); a.box(X1 - 100, YB - 250, 60, X1, YB, H);                                         // curb piers
  a.box(X0, YB - 250, 210, X1, YB, H); a.box(X0 + 100, YB - 330, 200, X1 - 100, YB - 250, 215);                                                                                        // lintel above the throat
  a.box(X0 + 100, YB - 100, 60, X1 - 100, YB, 210);                                                                           // back of the throat
  for (let i = 0; i < 6; i++) a.box(X0 + 130 + i * ((W - 260) / 5) - 3, YB - 250, 100, X0 + 130 + i * ((W - 260) / 5) + 3, YB - 100, 200);   // trash-rack bars? (throat ribs)
  // grate: frame + bars
  const gx0 = X0 + t - 30, gx1 = X1 - t + 30, gy0 = YF + t - 30, gy1 = YB - 330 + 30;
  a.box(gx0, gy0, gz, gx1, gy0 + 40, gz + 40); a.box(gx0, gy1 - 40, gz, gx1, gy1, gz + 40); a.box(gx0, gy0, gz, gx0 + 40, gy1, gz + 40); a.box(gx1 - 40, gy0, gz, gx1, gy1, gz + 40);
  const nb = Math.floor((gx1 - gx0 - 80) / 55);
  for (let i = 0; i <= nb; i++) { const x = gx0 + 40 + (i * (gx1 - gx0 - 80)) / nb; a.box(x - 10, gy0 + 40, gz + 5, x + 10, gy1 - 40, gz + 40); a.line(x, gy0 + 40, x, gy1 - 40, 'EQUIP-DETAIL'); }
  a.box(gx0 + 40, a.cy - 140, gz + 15, gx1 - 40, a.cy - 124, gz + 40);
  for (const x of [gx0 + 20, gx1 - 20]) for (const y of [gy0 + 20, gy1 - 20]) a.cyl(x, y, gz + 40, gz + 46, 9, 8);                 // grate bolts
  for (let i = 0; i < 5; i++) { const x = X0 + 220 + i * ((W - 440) / 4); a.cyl(x, YB - 40, 60, 90, 20, 8); }                              // chair stubs in the back course
  a.rect(X0, YF, X1, YB); a.rect(gx0, gy0, gx1, gy1); a.rect(X0 + 100, YB - 250, X1 - 100, YB, 'EQUIP-DETAIL'); a.line(X0, YB - 250, X1, YB - 250, 'EQUIP-HIDDEN');
  a.log('Added the pit with walls and floor, the gutter grate with frame and bars, the curb piers, the throat opening and its lintel (plan and 3D).');
}

/* ---------- drop inlet ---------- */
function dropInlet(a) {
  const { X0, X1, YF, YB, W, D, H, cx, cy } = a, t = 110, top = H - 90;
  a.box(X0, YF, 0, X1, YB, 130);
  a.box(X0, YF, 130, X0 + t, YB, top); a.box(X1 - t, YF, 130, X1, YB, top); a.box(X0 + t, YF, 130, X1 - t, YF + t, top); a.box(X0 + t, YB - t, 130, X1 - t, YB, top);
  a.box(X0 - 0, YF, top - 30, X1, YB, top);                                                                                 // collar rim course
  const fx0 = X0 + t - 20, fx1 = X1 - t + 20, fy0 = YF + t - 20, fy1 = YB - t + 20;
  a.box(fx0, fy0, top, fx1, fy0 + 45, H); a.box(fx0, fy1 - 45, top, fx1, fy1, H); a.box(fx0, fy0, top, fx0 + 45, fy1, H); a.box(fx1 - 45, fy0, top, fx1, fy1, H);
  const nb = Math.floor((fx1 - fx0 - 90) / 60);
  for (let i = 0; i <= nb; i++) { const x = fx0 + 45 + (i * (fx1 - fx0 - 90)) / nb; a.box(x - 11, fy0 + 45, top + 8, x + 11, fy1 - 45, H - 5); a.line(x, fy0 + 45, x, fy1 - 45, 'EQUIP-DETAIL'); }
  for (const f of [0.3, 0.7]) { const y = fy0 + 45 + (fy1 - fy0 - 90) * f; a.box(fx0 + 45, y - 12, top + 8, fx1 - 45, y + 12, H - 5); }
  a.box(cx - 150, YF - 0, top - 360, cx + 150, YF + t, top - 120);                                                          // throat notch frame on the front wall
  lathe(a, 'y', cx, 430, [[170, YB - t - 80], [215, YB - t - 80], [215, YB + 0], [170, YB + 0]], 24);                          // outlet pipe stub through the back wall
  for (let i = 0; i < 5; i++) a.box(cx - 30, YB - t - 4, top - 260 - i * 160, cx + 30, YB - t, top - 230 - i * 160);          // step irons on the inside face
  a.rect(X0, YF, X1, YB); a.rect(fx0, fy0, fx1, fy1, 'EQUIP-DETAIL'); a.rect(X0 + t, YF + t, X1 - t, YB - t, 'EQUIP-HIDDEN'); a.circ(cx, YB - t / 2, 215, 'EQUIP-HIDDEN');
  a.log('Added the base, four walls, the collar course, the cast grate frame with bars and cross bars, the throat on the front wall, an outlet pipe stub and step irons (plan and 3D).');
}

/* ---------- cycle stand (Sheffield) ---------- */
function sheffield(a) {
  const { X0, X1, W, H, cy } = a, r = 24, hw = W / 2 - r - 6, Rb = mn(hw, H * 0.3), zTop = H - r, zLeg = zTop - Rb, cx = a.cx;
  const pts = [[cx - hw, cy, 30], [cx - hw, cy, zLeg]];
  for (let k = 1; k <= 10; k++) { const t = (Math.PI / 2) * (k / 10); pts.push([cx - hw + Rb - Math.cos(t) * Rb, cy, zLeg + Math.sin(t) * Rb]); }
  for (let k = 10; k >= 0; k--) { const t = (Math.PI / 2) * (k / 10), q = [cx + hw - Rb + Math.cos(t) * Rb, cy, zLeg + Math.sin(t) * Rb], l = pts[pts.length - 1]; if (Math.hypot(q[0] - l[0], q[2] - l[2]) > 1) pts.push(q); }
  pts.push([cx + hw, cy, 30]);
  rod(a, pts, r, 12);
  a.xcyl(cx - hw, cx + hw, cy, H * 0.5, 18, 10);                                                                              // cross bar
  for (const s of [-1, 1]) {
    const x = cx + s * hw; a.cyl(x, cy, 0, 36, 30, 14); a.cyl(x, cy, 36, 44, 28, 14);                                          // ground collar
    a.circ(x, cy, r); a.circ(x, cy, 30, 'EQUIP-DETAIL');
  }
  a.line(cx - hw, cy, cx + hw, cy);
  a.log('Added the inverted-U steel tube with rounded bends, the cross bar and two ground collars (plan and 3D).');
}

/* ---------- raised timber deck ---------- */
function deck(a) {
  const { X0, X1, YF, YB, W, D, H } = a, bT = 28, jD = 140, bmD = 90, zJb = H - bT - jD, zBb = zJb - bmD;
  const bw = 140, gap = 6, nB = Math.floor((D - 50) / (bw + gap)), by0 = YF + 25 + ((D - 50) - nB * (bw + gap) + gap) / 2;
  const cut = W > 3500 ? 2 : 1;
  for (let i = 0; i < nB; i++) {
    const y = by0 + i * (bw + gap);
    if (cut === 1) { a.box(X0, y, H - bT, X1, y + bw, H); a.line(X0, y, X1, y, 'EQUIP-DETAIL'); } else {
      const xs = X0 + W * (0.35 + 0.1 * (i % 4)); a.box(X0, y, H - bT, xs - 3, y + bw, H); a.box(xs + 3, y, H - bT, X1, y + bw, H); a.line(X0, y, xs, y, 'EQUIP-DETAIL'); a.line(xs, y, X1, y, 'EQUIP-DETAIL');
    }
  }
  a.box(X0, YF, zJb, X1, YF + 25, H - 0.01); a.box(X0, YB - 25, zJb, X1, YB, H - 0.01); a.box(X0, YF, zJb, X0 + 25, YB, H - 0.01); a.box(X1 - 25, YF, zJb, X1, YB, H - 0.01);   // fascia / rim joists
  const nJ = Math.max(2, Math.round((W - 50) / 400));
  for (let i = 0; i <= nJ; i++) { const x = X0 + 25 + (i * (W - 50 - 45)) / nJ; a.box(x, YF + 25, zJb, x + 45, YB - 25, H - bT); a.line(x + 22, YF + 25, x + 22, YB - 25, 'EQUIP-HIDDEN'); }
  const bys = [YF + D * 0.2, YB - D * 0.2];
  for (const by of bys) a.box(X0 + 25, by - 40, zBb, X1 - 25, by + 40, zJb);                                                   // beams
  a.box(X0 + 25, YB - 70, zJb, X1 - 25, YB - 25, H - bT);                                                                          // ledger at the house wall
  for (let i = 0; i < nJ; i++) { const x = X0 + 25 + ((i + 0.5) * (W - 50 - 45)) / nJ; a.box(x, a.cy - 22, zJb, x + 45, a.cy + 22, H - bT); }   // blocking mid-span
  const nP = Math.max(2, Math.ceil(W / 2000) + 1);
  for (const by of bys) for (let i = 0; i < nP; i++) {
    const x = X0 + 150 + (i * (W - 300)) / (nP - 1);
    a.box(x - 125, by - 125, 0, x + 125, by + 125, 55); a.box(x - 50, by - 50, 55, x + 50, by + 50, zBb); a.box(x - 80, by - 45, zBb - 6, x + 80, by + 45, zBb);
    a.rect(x - 125, by - 125, x + 125, by + 125, 'EQUIP-HIDDEN'); a.rect(x - 50, by - 50, x + 50, by + 50, 'EQUIP-HIDDEN');
  }
  for (let i = 0; i <= nJ; i += 2) for (const s of [0, 1]) a.box(X0 + 25 + (i * (W - 95)) / nJ - 4 + s * 53, YB - 70, zJb + 20, X0 + 25 + (i * (W - 95)) / nJ + 49 + s * 8, YB - 66, zJb + 60);  // hangers at the ledger
  a.rect(X0, YF, X1, YB); a.rect(X0 + 25, YF + 25, X1 - 25, YB - 25, 'EQUIP-DETAIL');
  a.log('Added the decking boards with gaps and butt joints, rim joists, joists at 400 mm with blocking, two beams on posts and concrete pier blocks, and the ledger with hangers (plan and 3D).');
}

/* ---------- drive-through canopy ---------- */
function driveCanopy(a) {
  const { X0, X1, YF, YB, W, D, H, cx, cy } = a, cs = 220, zr = H - 380;
  for (const x of [X0 + 200, X1 - 200]) for (const y of [YF + 200, YB - 200]) {
    a.box(x - cs / 2, y - cs / 2, 60, x + cs / 2, y + cs / 2, zr); a.box(x - 190, y - 190, 0, x + 190, y + 190, 60);
    for (const dx of [-140, 140]) for (const dy of [-140, 140]) a.cyl(x + dx, y + dy, 60, 80, 10, 6);
    a.rect(x - cs / 2, y - cs / 2, x + cs / 2, y + cs / 2); a.rect(x - 190, y - 190, x + 190, y + 190, 'EQUIP-HIDDEN');
  }
  for (const y of [YF + 200, YB - 200]) a.box(X0 + 20, y - 100, zr, X1 - 20, y + 100, H - 200);                                 // main beams along x
  for (const x of [X0 + 200, X1 - 200]) a.box(x - 100, YF + 20, zr, x + 100, YB - 20, H - 200);                                 // beams along y
  a.box(cx - 60, YF + 20, zr + 60, cx + 60, YB - 20, H - 200);
  a.box(X0, YF, H - 200, X1, YB, H - 140);                                                                                      // roof deck
  a.box(X0, YF, H - 140, X1, YF + 70, H); a.box(X0, YB - 70, H - 140, X1, YB, H); a.box(X0, YF, H - 140, X0 + 70, YB, H); a.box(X1 - 70, YF, H - 140, X1, YB, H);   // parapet
  a.box(X0, YF, H - 520, X1, YF + 30, H - 140); a.box(X0 + 120, YF, H - 460, X1 - 120, YF + 8, H - 220);              // fascia + lit band
  a.box(X0, YB - 30, H - 520, X1, YB, H - 140);
  for (const x of [cx - 800, cx + 800]) for (const y of [cy - 800, cy + 800]) { a.cyl(x, y, H - 214, H - 200, 70, 14); a.circ(x, y, 70, 'EQUIP-DETAIL'); }   // down lights
  // clearance bar on the front columns
  const bz = 2300;
  for (const x of [X0 + 200, X1 - 200]) { a.box(x - 30, YF + 20, bz - 30, x + 30, YF + 140, bz + 30); a.tube([[x, YF + 50, zr], [x, YF + 50, bz + 30]], [8, 8], 6); }
  a.xcyl(X0 + 200, X1 - 200, YF + 50, bz, 38, 14);
  const nSeg = 10; for (let i = 0; i < nSeg; i += 2) { const x0 = X0 + 200 + ((X1 - X0 - 260) * i) / nSeg, x1 = X0 + 200 + ((X1 - X0 - 260) * (i + 1)) / nSeg; a.xcyl(x0, x1, YF + 50, bz, 41, 14); }   // hazard stripes
  for (const x of [cx - 600, cx + 600]) a.ell(x, YF + 50, bz - 130, 8, 8, 14, 6, 4);
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.line(cx, YF - 400, cx, YB + 0, 'EQUIP-SWING'); a.line(X0 + 200, YF + 50, X1 - 200, YF + 50, 'EQUIP-DETAIL'); a.rect(X0 + 200, YF + 40, X1 - 200, YF + 60);
  a.log('Added four columns on base plates, roof beams and deck with parapet and lit fascia, downlights, the clearance bar with hazard stripes and hangers, and the lane centerline (plan and 3D).');
}

/* ---------- dumpster enclosure ---------- */
function dumpsterEnc(a) {
  const { X0, X1, YF, YB, W, D, H } = a, t = 200, cn = Math.floor((H - 60) / 200), ch = (H - 40 - 8) / cn - 10;
  a.box(X0 + t, YF, 0, X1 - t, YB - t, 40);                                                                                    // slab
  const wall = (x0, y0, x1, y1) => {
    a.box(x0 + 8, y0 + 8, 0, x1 - 8, y1 - 8, H - 40);                                                                           // core
    for (let i = 0; i < cn; i++) { const z0 = 8 + i * (ch + 10), z1 = z0 + ch; a.box(x0, y0, z0, x1, y1, z1); }
    a.box(mx(X0, x0 - 20), mx(YF, y0 - 20), H - 40, mn(X1, x1 + 20), mn(0, y1 + 20), H);                                                                       // coping
    a.rect(x0, y0, x1, y1);
  };
  wall(X0, YB - t, X1, YB);
  wall(X0, YF + 300, X0 + t, YB - t);
  wall(X1 - t, YB - 1100 - 0, X1, YB - t); wall(X1 - t, YF + 300, X1, YB - 1900 + 0 * 1);
  // pilasters at the gate
  for (const x of [X0, X1 - 300]) { a.box(x, YF, 0, x + 300, YF + 300, H - 50); a.box(mx(X0, x - 15), YF, H - 50, mn(X1, x + 315), YF + 315, H); a.rect(x, YF, x + 300, YF + 300); }
  // gate leaves
  const gw = (W - 600 - 20) / 2, gz0 = 90, gz1 = H - 120;
  for (const [g0, g1, hinge] of [[X0 + 310, X0 + 310 + gw, 'L'], [X1 - 310 - gw, X1 - 310, 'R']]) {
    a.frame(g0, gz0, g1, gz1, YF + 40, YF + 90, 50);
    a.box(g0, YF + 55, (gz0 + gz1) / 2 - 25, g1, YF + 75, (gz0 + gz1) / 2 + 25);
    for (let x = g0 + 130; x < g1 - 60; x += 100) a.box(x - 12, YF + 50, gz0 + 50, x + 12, YF + 80, gz1 - 50);                    // slats
    const hx = hinge === 'L' ? g0 : g1;
    for (const z of [gz0 + 250, gz1 - 250]) { a.cyl(hx + (hinge === 'L' ? -14 : 14), YF + 65, z - 60, z + 60, 14, 8); a.box(hinge === 'L' ? hx - 10 : hx - 300, YF + 36, z - 30, hinge === 'L' ? hx + 300 : hx + 10, YF + 40, z + 30); }
    a.cyl(hinge === 'L' ? g1 - 30 : g0 + 30, YF + 20, 0, 350, 10, 8); a.box(hinge === 'L' ? g1 - 90 : g0 + 40, YF + 36, 1000, hinge === 'L' ? g1 - 40 : g0 + 90, YF + 40, 1100);   // drop bolt + handle
    a.rect(g0, YF + 40, g1, YF + 90);
    a.line(hx, YF + 65, hx, YF - gw, 'EQUIP-SWING'); a.arc(hx, YF + 65, gw, hinge === 'L' ? 270 : 180, hinge === 'L' ? 360 : 270);
  }
  a.box(X0 + t + 150, YB - t - 220, 40, X1 - t - 150, YB - t - 60, 190); a.rect(X0 + t + 150, YB - t - 220, X1 - t - 150, YB - t - 60, 'EQUIP-DETAIL');   // curb stop
  a.box(X1 - t - 10, YB - 1900, 0, X1 - t, YB - 1100, 12);
  a.line(X1 - t, YB - 1900, X1 - t, YB - 1100, 'EQUIP-HIDDEN'); a.clear('gate swing', X0, YF - gw, X1, YF, 80);
  a.log('Added three masonry walls with block courses and coping, gate pilasters, the two-leaf steel gate with slats, hinges, drop bolt and swings, the pedestrian opening and the curb stop (plan and 3D).');
}

/* ---------- exterior stair ---------- */
function stair(a) {
  const { X0, X1, YF, YB, W, D, H } = a, rise = H / 3, tg = [YF, YF + 300, YF + 600, YB], tT = 38;
  for (const x of [X0, X1 - 45, a.cx - 22]) for (let i = 0; i < 3; i++) a.box(x, tg[i], 0, x + 45, YB, rise * (i + 1) - tT);          // stepped stringers
  for (let i = 0; i < 3; i++) {
    const z = rise * (i + 1), y0 = tg[i] - (i === 0 ? 0 : 0) - 25 * 0, y1 = tg[i + 1];
    const wB = (y1 - y0 - 6) / 2;
    for (let b = 0; b < 2; b++) {
      const ya = y0 + b * (wB + 6) - (i === 0 && b === 0 ? 0 : 0);
      a.box(X0, ya, z - tT, X1, ya + wB, z);
      a.line(X0, ya, X1, ya, 'EQUIP-DETAIL');
      for (const sx of [X0 + 22, a.cx, X1 - 22]) screw(a, sx, ya + wB / 2, z, 6, 4, 'z');
    }
    a.box(X0 + 45, tg[i] + 0, rise * i, X1 - 45, tg[i] + 19, z - tT);                                                              // riser
  }
  a.rect(X0, YF, X1, YB);
  for (let i = 1; i < 3; i++) a.line(X0, tg[i], X1, tg[i]);
  a.line(a.cx, YF + 100, a.cx, YB - 150, 'EQUIP-SWING'); a.line(a.cx, YB - 150, a.cx - 80, YB - 280, 'EQUIP-SWING'); a.line(a.cx, YB - 150, a.cx + 80, YB - 280, 'EQUIP-SWING');
  a.log('Added three stepped stringers, riser boards, tread boards with gaps and screws; plan shows the treads and the up arrow.');
}

/* ---------- flagpole ---------- */
function flagpole(a) {
  const { X0, X1, W, H, cx, cy } = a, pr0 = 70, pr1 = 28, hp = W / 2;
  a.box(cx - hp, cy - hp, 0, cx + hp, cy + hp, 20);                                                                            // base plate
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { a.cyl(cx + dx * (hp - 28), cy + dy * (hp - 28), 20, 62, 8, 6); a.cyl(cx + dx * (hp - 28), cy + dy * (hp - 28), 30, 52, 14, 6); a.circ(cx + dx * (hp - 28), cy + dy * (hp - 28), 14, 'EQUIP-DETAIL'); }
  lathe(a, 'z', cx, cy, [[0, 20], [105, 20], [105, 40], [88, 60], [74, 190], [0, 190]], 24);                                     // flash collar
  const zA = 190, zB = H - 230;
  a.tube([[cx, cy, zA], [cx, cy, zB]], [pr0 * 0.96, pr1], 28);                                                                 // tapered pole
  const rAt = (z) => pr0 * 0.96 + (pr1 - pr0 * 0.96) * ((z - zA) / (zB - zA));
  lathe(a, 'z', cx, cy, [[0, H - 230], [pr1 + 10, H - 230], [pr1 + 18, H - 215], [pr1 + 18, H - 155], [pr1, H - 140], [0, H - 140]], 20);   // truck
  a.ycyl(cy - 30, cy + 30, cx, H - 185, 30, 14);                                                                               // pulley
  a.ell(cx, cy, H - 70, 70, 70, 70, 24, 14);                                                                                   // ball finial
  const hz = []; for (let k = 0; k <= 10; k++) hz.push(H - 190 - (k * (H - 190 - 1500)) / 10);
  for (const s of [-1, 1]) a.tube(hz.map((z) => [cx + s * 6, cy - rAt(z) - 6, z]), hz.map(() => 3.5), 5);                       // halyard
  const cz = 1500, cr = rAt(cz);
  a.box(cx - 70, cy - cr - 40, cz - 12, cx + 70, cy - cr, cz + 12);                                                            // cleat
  for (const s of [-1, 1]) a.box(cx + s * 70 - (s > 0 ? 30 : 0), cy - cr - 40, cz - 12, cx + s * 70 + (s > 0 ? 0 : 30), cy - cr - 14, cz + 40);
  a.box(cx - 40, cy - cr - 8, cz - 90, cx + 40, cy - cr, cz + 100);
  a.circ(cx, cy, pr0 * 0.96); a.circ(cx, cy, pr1, 'EQUIP-DETAIL'); a.rect(cx - hp, cy - hp, cx + hp, cy + hp, 'EQUIP-DETAIL');
  a.log('Added the base plate with four anchor bolts and nuts, the flash collar, the tapered pole, the truck with pulley, the ball finial, the halyard and the cleat (plan and 3D).');
}

/* ---------- garden fountain, tiered ---------- */
function fountain(a) {
  const { W, H, cx, cy } = a, ro = W / 2 - 4, wI = ro - 210;
  const hs = H / 750;
  lathe(a, 'z', cx, cy, [[wI, 0], [ro, 0], [ro, 430 * hs], [ro - 18, 455 * hs], [ro - 190, 455 * hs], [ro - 210, 435 * hs]], 56);          // basin wall with rolled rim
  lathe(a, 'z', cx, cy, [[0, 0], [wI, 0], [wI, 300 * hs], [0, 300 * hs]], 56);                                                           // basin floor
  lathe(a, 'z', cx, cy, [[0, 360 * hs], [wI - 10, 360 * hs], [wI - 10, 372 * hs], [0, 372 * hs]], 56);                                    // water
  const p = (r, z) => [r * hs, z * hs];
  const ped = [p(0, 300), p(330, 300), p(330, 345), p(220, 372), p(150, 410), p(112, 470), p(100, 520), p(140, 540), p(250, 560), p(370, 598), p(430, 650), p(420, 660), p(350, 630), p(240, 600), p(110, 585), p(0, 585)];
  lathe(a, 'z', cx, cy, ped, 48);
  lathe(a, 'z', cx, cy, [p(0, 585), p(70, 585), p(55, 625), p(90, 655), p(170, 690), p(200, 738), p(190, 742), p(160, 708), p(75, 678), p(0, 672)], 40);   // upper bowl
  lathe(a, 'z', cx, cy, [p(0, 672), p(26, 672), p(14, 740), p(0, 750)], 14);                                                              // jet
  const ang = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * TAU) / 8);
  for (const g of ang) { const x = cx + Math.cos(g) * 205 * hs, y = cy + Math.sin(g) * 205 * hs; a.ell(x, y, 600 * hs, 10, 10, 26, 6, 4); }        // drops from the upper bowl
  for (const g of ang) { const x = cx + Math.cos(g) * (ro - 95), y = cy + Math.sin(g) * (ro - 95); a.cyl(x, y, 455 * hs, 480 * hs, 14, 8); a.circ(x, y, 14, 'EQUIP-DETAIL'); }   // rim studs
  a.circ(cx, cy, ro); a.circ(cx, cy, wI); a.circ(cx, cy, 330 * hs, 'EQUIP-DETAIL'); a.circ(cx, cy, 200 * hs, 'EQUIP-DETAIL'); a.circ(cx, cy, 70 * hs);
  a.log('Added the basin with a rolled rim, floor and water surface, the pedestal with a lower bowl, the upper bowl, the jet and drops (plan and 3D).');
}

/* ---------- wall fountain ---------- */
function wallFountain(a) {
  const { X0, X1, YF, YB, W, D, H, cx } = a, pt = 45, zc = H - W / 2;
  const arch = [[X0, 0], [X1, 0], [X1, zc]]; for (let k = 1; k < 18; k++) { const t = (Math.PI * k) / 18; arch.push([cx + Math.cos(t) * W / 2, zc + Math.sin(t) * W / 2]); } arch.push([X0, zc]);
  extr(a, arch, 'y', YB - pt, YB);
  const ia = (inset) => { const r = W / 2 - inset, p = [[X0 + inset, 380], [X1 - inset, 380], [X1 - inset, zc]]; for (let k = 1; k < 18; k++) { const t = (Math.PI * k) / 18; p.push([cx + Math.cos(t) * r, zc + Math.sin(t) * r]); } p.push([X0 + inset, zc]); return p; };
  extr(a, ia(55), 'y', YB - pt - 14, YB - pt);                                                                                   // raised panel
  extr(a, ia(95), 'y', YB - pt - 22, YB - pt - 14);                                                                              // inner panel
  a.ycyl(YB - pt - 22 - 28, YB - pt - 22, cx, 640, 52, 20);                                 // boss
  a.tube([[cx, YB - pt - 50, 640], [cx, YB - pt - 90, 636], [cx, YB - pt - 105, 612]], [17, 15, 15], 10);                        // spout
  const sp = []; for (let k = 0; k <= 8; k++) { const f = k / 8; sp.push([cx, YB - pt - 105 - 50 * f, 608 - 230 * f * f * 1.1]); }
  a.tube(sp, sp.map(() => 6), 6);                                                                                                  // water stream
  const ry = D - pt - 20, rx = W / 2 - 40, cyb = YB - pt;
  const ell = (k, n, sx, sy) => [cx + Math.cos((Math.PI * k) / n) * sx, cyb - Math.sin((Math.PI * k) / n) * sy];
  const halfE = (sx, sy, n = 14) => { const p = []; for (let k = 0; k <= n; k++) p.push(ell(k, n, sx, sy)); return p; };
  extr(a, halfE(rx * 0.55, ry * 0.6), 'z', 130, 250); extr(a, halfE(rx * 0.8, ry * 0.8), 'z', 250, 320);                          // corbel
  extr(a, halfE(rx, ry), 'z', 320, 360);                                                                                           // basin floor
  const o = halfE(rx, ry, 16), inn = halfE(rx - 26, ry - 26, 16);
  for (let k = 0; k < 16; k++) extr(a, [o[k], o[k + 1], inn[k + 1], inn[k]], 'z', 360, 440);                                       // basin wall
  extr(a, halfE(rx - 26, ry - 26, 14), 'z', 360, 400);                                                                             // water
  a.box(X0 + 20, YB - pt - 4, 0, X1 - 20, YB - pt, 130); a.box(X0, YF, 0, X1, YB, 40);                                              // plinth + base
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.rect(X0, YB - pt, X1, YB); a.poly(halfE(rx, ry, 16)); a.poly(halfE(rx - 26, ry - 26, 16), 'EQUIP-DETAIL'); a.circ(cx, YB - pt - 30, 17);
  a.log('Added the arched back panel with raised inner panels, the boss and spout with a falling stream, the corbel and the half-round basin with a rim (plan and 3D).');
}

/* ---------- single garden / fence gate ---------- */
function gardenGate(a) {
  const { X0, X1, YF, YB, W, H, cy } = a, sT = 38;
  const z0 = 60, zTopRail = H - 230, zBot = 150, gl = cy - 15, gr = cy + 15;
  a.box(X0, gl, z0, X0 + sT, gr, H - 90); a.box(X1 - sT, gl, z0, X1, gr, H - 90);                                                        // stiles
  a.box(X0 + sT, gl, zTopRail, X1 - sT, gr, zTopRail + 40); a.box(X0 + sT, gl, zBot, X1 - sT, gr, zBot + 40);                            // rails
  a.ell(X0 + sT / 2, cy, H - 90, 22, 15, 22, 10, 6); a.ell(X1 - sT / 2, cy, H - 90, 22, 15, 22, 10, 6);                               // stile caps
  const n = Math.floor((W - 2 * sT - 20) / 95), pw = 28, span = (W - 2 * sT - pw) / n;
  for (let i = 0; i <= n; i++) {
    const x = X0 + sT + pw / 2 + i * span;
    a.box(x - pw / 2, cy - 9, 90, x + pw / 2, cy + 9, H - 70);
    extr(a, [[x - pw / 2, H - 70], [x + pw / 2, H - 70], [x, H]], 'y', cy - 9, cy + 9);
    for (const z of [zBot + 20, zTopRail + 20]) screw(a, x, cy - 15, z, 5, 3);
    a.line(x, gl, x, gr, 'EQUIP-DETAIL');
  }
  a.tube([[X0 + sT, cy + 16, zBot + 40], [X1 - sT, cy + 16, zTopRail]], [11, 11], 8);                                                     // brace
  for (const z of [zBot + 60, zTopRail - 40]) { a.box(X0, gl - 5, z - 18, X0 + 260, gl, z + 18); a.ycyl(cy - 14, cy + 14, X0 + 11, z, 11, 8); }   // strap hinges
  a.box(X1 - 90, gl - 6, H * 0.55 - 20, X1 - 20, gl, H * 0.55 + 20); a.xcyl(X1 - 150, X1 - 40, gl - 6, H * 0.55 + 5, 4, 8); a.ell(X1 - 150, gl - 6, H * 0.55 + 5, 10, 4, 10, 8, 5);   // thumb latch
  a.rect(X0, gl, X1, gr); a.line(X0, cy, X0, YF - W, 'EQUIP-SWING'); a.arc(X0, cy, W, 270, 360); a.circ(X0 + 11, cy, 11, 'EQUIP-DETAIL');
  a.clear('gate swing', X0, YF - W, X1, YF, 80);
  a.log('Added the framed leaf with pointed pickets, rails, stile caps, a diagonal brace, strap hinges and a thumb latch; plan shows the swing.');
}

/* ---------- glazed entrance vestibule ---------- */
function vestibule(a) {
  const { X0, X1, YF, YB, W, D, H } = a, fz = 60, rz = H - 260, ft = 70, dh = 2250;
  a.box(X0, YF, 0, X1, YB, fz);                                                                                                 // threshold slab
  a.box(X0, YF, rz, X1, YB, rz + 110); a.box(X0 - 0.01, YF, rz + 110, X1, YB, H - 60); a.box(X0, YF, H - 60, X1, YB, H);           // roof slab and fascia
  a.box(X0 - 0, YF, rz - 30, X1, YF + 70, rz); a.box(X0, YB - 70, rz - 30, X1, YB, rz); a.box(X0, YF, rz - 30, X0 + 70, YB, rz); a.box(X1 - 70, YF, rz - 30, X1, YB, rz);   // head frame
  for (const [x, y] of [[X0, YF], [X1 - 80, YF], [X0, YB - 80], [X1 - 80, YB - 80]]) a.box(x, y, fz, x + 80, y + 80, rz - 30);       // corner posts
  // side walls (along y): glazed bays
  const nBay = 3;
  for (const [cx0, cx1] of [[X0, X0 + 80], [X1 - 80, X1]]) {
    for (let i = 0; i < nBay; i++) { const y0 = YF + 80 + (i * (D - 160)) / nBay, y1 = YF + 80 + ((i + 1) * (D - 160)) / nBay; gframe(a, 'y', y0, y1, fz, rz - 30, cx0 + 10, cx1 - 10, 55); a.line(cx0 + 40, y0, cx0 + 40, y1, 'EQUIP-DETAIL'); }
    a.box(cx0, YF + 80, fz, cx1, YB - 80, fz + 120);
  }
  // door lines
  const pairs = W > 4000 ? 2 : 1, dw = 900;
  for (const [yy, face] of [[YF, -1], [YB - 80, 1]]) {
    const y0 = yy + (face < 0 ? 0 : 0), y1 = y0 + 80, ym = (y0 + y1) / 2;
    const sideW = (W - 160 - pairs * 2 * dw) / 2;
    gframe(a, 'x', X0 + 80, X0 + 80 + sideW, fz, dh, y0 + 10, y1 - 10, 55); gframe(a, 'x', X1 - 80 - sideW, X1 - 80, fz, dh, y0 + 10, y1 - 10, 55);   // sidelights
    gframe(a, 'x', X0 + 80, X1 - 80, dh, rz - 30, y0 + 10, y1 - 10, 55);                                                         // transom
    for (let p = 0; p < pairs; p++) {
      const px0 = X0 + 80 + sideW + (p * (W - 160 - 2 * sideW)) / pairs, pcx = px0 + dw;
      for (const [la, lb, hing] of [[px0 + 6, pcx - 3, 'L'], [pcx + 3, pcx + dw - 6, 'R']]) {
        gframe(a, 'x', la, lb, fz, dh - 20, ym - 25, ym + 25, 95);
        const hx = hing === 'L' ? la : lb, ex = hing === 'L' ? lb : la;
        a.xcyl(mn(ex, ex + (hing === 'L' ? -160 : 160)), mx(ex, ex + (hing === 'L' ? -160 : 160)), ym - 33, 1000, 8, 10);          // push bar
        a.box(ex - (hing === 'L' ? 80 : -80) - 6, ym - 33, 880, ex - (hing === 'L' ? 80 : -80) + 6, ym - 25, 1120);
        a.box(la, ym - 12, 0, lb, ym + 12, 0.01);
        a.line(hx, ym, hx, ym + face * (face < 0 ? -dw : dw) * 0, 'EQUIP-DETAIL');
        a.arc(hx, ym, dw - 9, face < 0 ? (hing === 'L' ? 270 : 180) : (hing === 'L' ? 270 : 180), face < 0 ? (hing === 'L' ? 360 : 270) : (hing === 'L' ? 360 : 270));
      }
      a.box(px0 + dw - 20, y0 + 10, dh - 70, px0 + dw + 20, y1 - 10, dh); a.rect(px0, y0, px0 + 2 * dw, y1, 'EQUIP-DETAIL');
    }
    a.rect(X0 + 80, y0 + 10, X1 - 80, y1 - 10);
    a.box(X0 + 80, y0 + 10, fz, X1 - 80, y1 - 10, fz + 10);
  }
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.rect(X0, YF, X0 + 80, YB); a.rect(X1 - 80, YF, X1, YB);
  a.log('Added the threshold, corner posts, glazed side bays, door lines with sidelights, transoms, framed glazed door pairs with push bars and 90 degree swings, the roof slab and fascia (plan and 3D).');
}

/* ---------- gravel parking space ---------- */
function gravelSpace(a) {
  const { X0, X1, YF, YB, W, D, H } = a, e = 40, rnd = rng(1234);
  a.box(X0, YF, 0, X1, YB, H * 0.45);                                                                                           // compacted base
  a.box(X0, YF, 0, X1, YF + e, H); a.box(X0, YB - e, 0, X1, YB, H); a.box(X0, YF, 0, X0 + e, YB, H); a.box(X1 - e, YF, 0, X1, YB, H);   // edging boards
  const n = Math.round((W * D) / 280000);
  for (let i = 0; i < n; i++) {
    const rx = 50 + rnd() * 70, ry = 45 + rnd() * 60, rz = 8 + rnd() * 10, x = X0 + e + rx + rnd() * (W - 2 * e - 2 * rx), y = YF + e + ry + rnd() * (D - 2 * e - 2 * ry);
    a.ell(x, y, H * 0.45 + rz * 0.4, rx, ry, rz, 8, 4);
    if (i < 55) a.circ(x, y, mn(rx, ry) * 0.5, 'EQUIP-DETAIL');
  }
  for (const x of [X0 + 120, X1 - 120]) a.box(x - 25, YF + e, H * 0.45, x + 25, YB - e, H * 0.45 + 3);                          // painted stall lines
  a.box(X0 + e, YB - e - 60, H * 0.45, X1 - e, YB - e, H * 0.45 + 3);
  a.rect(X0, YF, X1, YB); a.rect(X0 + e, YF + e, X1 - e, YB - e, 'EQUIP-DETAIL'); a.line(X0 + 120, YF + e, X0 + 120, YB - e); a.line(X1 - 120, YF + e, X1 - 120, YB - e);
  a.line(a.cx, YF + 600, a.cx, YB - 800, 'EQUIP-SWING'); a.line(a.cx, YB - 800, a.cx - 150, YB - 1000, 'EQUIP-SWING'); a.line(a.cx, YB - 800, a.cx + 150, YB - 1000, 'EQUIP-SWING');
  a.log('Added the compacted base, edging boards, scattered gravel stones, painted stall lines and a back line (plan and 3D).');
}

/* ---------- guard booth ---------- */
function guardBooth(a) {
  const { X0, X1, YF, YB, W, D, H } = a, o = 120, x0 = X0 + o, x1 = X1 - o, y0 = YF + o, y1 = YB - o, pl = 150, rz = H - 280, ft = 80;
  a.box(X0 + 40, YF + 40, 0, X1 - 40, YB - 40, pl);                                                                              // plinth
  for (const [x, y] of [[x0, y0], [x1 - ft, y0], [x0, y1 - ft], [x1 - ft, y1 - ft]]) a.box(x, y, pl, x + ft, y + ft, rz);        // corner posts
  a.box(x0, y0, pl, x1, y1, pl + 40); a.box(x0, y0, rz - 70, x1, y1, rz);                                                         // sill + head beam
  a.box(x0, y1 - 40, pl, x1, y1, rz); a.rect(x0, y1 - 40, x1, y1);                                                               // solid back wall
  for (let z = pl + 150; z < rz - 100; z += 90) a.box(x0 + 300, y1 - 48, z, x0 + 800, y1 - 40, z + 40);                            // vent louvres
  // front glazed wall with a sliding window
  const wz0 = pl + 900;
  a.box(x0 + ft, y0, pl + 40, x1 - ft, y0 + 40, wz0); gframe(a, 'x', x0 + ft, x1 - ft, wz0, rz - 70, y0, y0 + 40, 45);
  a.box(x0 + (x1 - x0) * 0.3, y0 - 14, wz0 + 90, x0 + (x1 - x0) * 0.7, y0 - 10, rz - 160); a.xcyl(x0 + (x1 - x0) * 0.5 - 60, x0 + (x1 - x0) * 0.5 + 60, y0 - 20, wz0 + 500, 9, 8);
  a.box(x0 - 60, y0 - 70, wz0 - 20, x1 + 60, y0, wz0);                                                                           // service sill ledge
  // left side window, right side door
  gframe(a, 'y', y0 + ft, y1 - ft, wz0 - 50, rz - 70, x0, x0 + 40, 45); a.box(x0, y0 + ft, pl + 40, x0 + 40, y1 - ft, wz0 - 50);
  const dw = 860, dy0 = y0 + 160;
  a.box(x1 - 40, y0 + ft, pl + 40, x1, dy0, rz - 70); a.box(x1 - 40, dy0 + dw, pl + 40, x1, y1 - ft, rz - 70); a.box(x1 - 40, dy0, rz - 340, x1, dy0 + dw, rz - 70);
  gframe(a, 'y', dy0 + 15, dy0 + dw - 15, pl + 40, rz - 350, x1 - 32, x1 - 8, 80); a.box(x1 + 0.01, dy0 + dw - 85, pl + 1000, x1 + 38, dy0 + dw - 55, pl + 1060);
  a.ycyl(dy0 + dw - 85, dy0 + dw - 20, x1 + 36, pl + 1030, 10, 8); a.ycyl(dy0 + 10, dy0 + 40, x1 + 4, pl + 300, 8, 8); a.ycyl(dy0 + 10, dy0 + 40, x1 + 4, rz - 450, 8, 8);
  // roof
  a.box(X0, YF, rz, X1, YB, rz + 170); a.box(X0, YF, rz + 170, X1, YF + 60, H); a.box(X0, YB - 60, rz + 170, X1, YB, H); a.box(X0, YF, rz + 170, X0 + 60, YB, H); a.box(X1 - 60, YF, rz + 170, X1, YB, H);
  a.box(a.cx - 250, a.cy - 200, rz + 170, a.cx + 250, a.cy + 200, rz + 220);                                                      // roof vent
  // counter, shelf and stool inside
  a.box(x0 + 80, y0 + 70, pl + 40, x1 - 500, y0 + 520, pl + 760); a.box(x0 + 60, y0 + 50, pl + 760, x1 - 480, y0 + 540, pl + 800);
  a.box(x1 - 420, y1 - 520, pl + 40, x1 - 180, y1 - 280, pl + 440); a.box(x1 - 400, y1 - 510, pl + 440, x1 - 360, y1 - 290, pl + 800);
  a.rect(x0, y0, x1, y1); a.rect(x0 + 80, y0 + 70, x1 - 500, y0 + 520, 'EQUIP-DETAIL'); a.rect(x1 - 420, y1 - 520, x1 - 180, y1 - 280, 'EQUIP-DETAIL');
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.line(x0 + ft, y0, x1 - ft, y0, 'EQUIP-DETAIL');
  a.line(x1, dy0, x1 + dw, dy0, 'EQUIP-SWING'); a.arc(x1, dy0, dw, 0, 90);
  a.clear('door swing', x1, dy0, x1 + dw, dy0 + dw, 80);
  a.log('Added the plinth, corner posts, the glazed front with a sliding window and service ledge, a side window, the door with swing and handle, the roof with a parapet, a counter and stool inside (plan and 3D).');
}

/* ---------- hedge ---------- */
function hedge(a) {
  const { X0, X1, YF, YB, W, D, H, cy } = a, hw = D * 0.43, z0 = mn(120, H * 0.2), rr = mn(hw * 0.85, H * 0.22, 220), rnd = rng(11 + Math.round(H));
  a.box(X0, YF, 0, X1, YB, 40);                                                                                                 // mulch bed
  const nSt = Math.max(3, Math.round(W / 380));
  for (let i = 0; i < nSt; i++) { const x = X0 + 80 + (i * (W - 160)) / (nSt - 1); a.cyl(x, cy + (i % 2 ? 40 : -40), 40, z0 + 20, 20, 8); a.circ(x, cy + (i % 2 ? 40 : -40), 20, 'EQUIP-DETAIL'); }
  const pr = [[cy - hw, z0], [cy + hw, z0], [cy + hw, H - rr]];
  for (let k = 1; k <= 8; k++) { const t = (Math.PI / 2) * (k / 8); pr.push([cy + hw - rr + Math.cos(t) * rr, H - rr + Math.sin(t) * rr]); }
  for (let k = 0; k <= 8; k++) { const t = (Math.PI / 2) * (k / 8); pr.push([cy - hw + rr - Math.sin(t) * rr, H - rr + Math.cos(t) * rr]); }
  extr(a, pr, 'x', X0 + 25, X1 - 25);
  const nx = Math.max(3, Math.round((W - 40) / 235)), step = (W - 40) / nx, rowsV = Math.max(1, Math.round((H - z0) / 330));
  for (let i = 0; i < nx; i++) {
    const x = X0 + 20 + (i + 0.5) * step;
    a.ell(x, cy, H - 42, step * 0.5 + 2, hw * 0.55, 42, 8, 4);                                                                   // top crown
    for (let j = 0; j < rowsV; j++) {
      const z = z0 + 40 + ((H - rr - z0 - 60) * (j + 0.5)) / rowsV, off = (j % 2) * step * 0.5, xx = x + off;
      const jx = (rnd() - 0.5) * 30, jz = (rnd() - 0.5) * 50, sz = 85 + rnd() * 55;
      if (xx + step * 0.5 + 2 <= X1 - 18) for (const s of [-1, 1]) a.ell(xx + jx * s, cy + s * (hw - 8), z + jz * s, step * (0.42 + rnd() * 0.08), 46, sz, 9, 5);
    }
    a.circ(x, cy, hw * 0.8, 'EQUIP-DETAIL');
  }
  a.rect(X0, YF, X1, YB); a.rect(X0 + 25, cy - hw, X1 - 25, cy + hw, 'EQUIP-DETAIL');
  a.log('Added the mulch bed, visible stems, the clipped hedge body with rounded shoulders, a crown of foliage bumps and rows of leaf clumps on both faces (plan and 3D).');
}

/* ---------- hospital accessible ramp with handrails ---------- */
function ramp(a, name) {
  const { X0, X1, YF, YB, W, D, H } = a, rise = num(name, /(\d+) mm rise/, 600), Ls = mn(W - 1200, rise * 12), xs = X0 + Ls;
  const zDeck = (x) => (x <= xs ? 40 + (rise - 40) * ((x - X0) / Ls) : rise);
  extr(a, [[X0, 0], [X1, 0], [X1, rise], [xs, rise], [X0, 40]], 'y', YF + 120, YB - 120);                                           // solid deck
  for (const [ya, yb] of [[YF, YF + 120], [YB - 120, YB]]) {                                                                         // kerb upstands
    extr(a, [[X0, 0], [xs, 0], [xs, rise + 100], [X0, 140]], 'y', ya, yb); extr(a, [[xs, 0], [X1, 0], [X1, rise + 100], [xs, rise + 100]], 'y', ya, yb);
  }
  const nj = Math.round(Ls / 1500);
  for (let i = 1; i < nj; i++) { const x = X0 + (i * Ls) / nj; a.box(x - 6, YF + 120, zDeck(x), x + 6, YB - 120, zDeck(x) + 4); a.line(x, YF + 120, x, YB - 120, 'EQUIP-DETAIL'); }
  for (let i = 0; i < 12; i++) { const x = X0 + 40 + i * 52; a.box(x, YF + 130, zDeck(x), x + 16, YB - 130, zDeck(x) + 5); }               // tactile strip at the foot
  for (let i = 0; i < 12; i++) { const x = X1 - 640 + i * 52; a.box(x, YF + 130, rise, x + 16, YB - 130, rise + 5); }                    // tactile strip at the top
  const pH = H - rise, np = Math.max(3, Math.round(W / 1500) + 1), xsP = Array.from({ length: np }, (_, i) => X0 + 120 + (i * (W - 240)) / (np - 1));
  for (const sy of [YF + 60, YB - 60]) {
    const up = [], lo = [];
    for (const x of xsP) {
      const zb = zDeck(x) + 100;
      a.box(x - 25, sy - 25, zb - 100, x + 25, sy + 25, zb + pH - 120); a.rect(x - 25, sy - 25, x + 25, sy + 25);
      a.ell(x, sy, zb + pH - 115, 30, 30, 18, 8, 4);
      up.push([x, sy, zb + pH - 160]); lo.push([x, sy, zb + pH * 0.5 - 120]);
    }
    rod(a, up, 24, 10); rod(a, lo, 20, 10);
    a.line(X0 + 120, sy, X1 - 120, sy, 'EQUIP-DETAIL');
  }
  a.rect(X0, YF, X1, YB); a.rect(X0, YF + 120, X1, YB - 120, 'EQUIP-DETAIL'); a.line(xs, YF + 120, xs, YB - 120);
  a.line(X0 + 300, a.cy, xs - 400, a.cy, 'EQUIP-SWING'); a.line(xs - 400, a.cy, xs - 600, a.cy - 120, 'EQUIP-SWING'); a.line(xs - 400, a.cy, xs - 600, a.cy + 120, 'EQUIP-SWING');
  a.log('Added the solid sloped deck with a level top landing, kerb upstands, control joints, tactile strips and double handrails on posts along both sides (plan and 3D).');
}

/* ---------- hospital campus wayfinding totem ---------- */
function totem(a, name) {
  const { X0, X1, YF, YB, W, D, H, cx, cy } = a, n = num(name, /(\d+) panels/, 4), yc = cy;
  a.box(X0, YF, 0, X1, YB, 130);                                                                                                 // concrete footing
  a.box(X0 + 60, YF + 50, 130, X1 - 60, YB - 50, 170); a.rect(X0, YF, X1, YB); a.rect(X0 + 60, YF + 50, X1 - 60, YB - 50, 'EQUIP-DETAIL');
  a.box(cx - 65, yc + 5, 170, cx + 65, yc + 135, H - 120);                                                                       // steel spine
  a.rect(cx - 65, yc + 5, cx + 65, yc + 135);
  for (const dx of [-45, 45]) for (const dy of [30, 110]) a.cyl(cx + dx, yc + dy, 170, 182, 10, 6);                              // base plate bolts
  const z0 = 190, z1 = H - 140, pitch = (z1 - z0) / n, ph = pitch - 24, rnd = rng(5 + n);
  for (let i = 0; i < n; i++) {
    const zb = z1 - (i + 1) * pitch + 12, zt = zb + ph, dir = i % 2 ? -1 : 1;
    const bx0 = dir > 0 ? cx - 340 : cx - 220, bx1 = dir > 0 ? cx + 220 : cx + 340;
    a.box(bx0, yc - 45, zb, bx1, yc + 5, zt);
    const hx = dir > 0 ? bx1 : bx0;
    extr(a, [[hx, zb], [hx, zt], [hx + dir * 120, (zb + zt) / 2]], 'y', yc - 45, yc + 5);
    a.ycyl(yc - 50, yc - 45, bx0 + (dir > 0 ? 100 : 460), (zb + zt) / 2, mn(ph * 0.3, 55), 18);                                    // pictogram disc
    for (let k = 0; k < 2; k++) { const w = 220 + rnd() * 120; const tx = dir > 0 ? bx0 + 190 : bx0 + 40; a.box(tx, yc - 50, zb + ph * (0.55 - 0.3 * k) - 12, tx + w, yc - 45, zb + ph * (0.55 - 0.3 * k) + 12); }
    for (const dx of [bx0 + 25, bx1 - 25]) for (const dz of [zb + 25, zt - 25]) a.ycyl(yc - 52, yc - 45, dx, dz, 6, 6);               // fixings
    a.box(cx - 55, yc - 5, zb + ph * 0.2, cx + 55, yc + 5, zb + ph * 0.8);                                                        // mounting plate
    a.rect(bx0, yc - 45, bx1, yc + 5, 'EQUIP-HIDDEN');
  }
  extr(a, [[yc - 60, H - 120], [yc + 140, H - 120], [yc + 40, H]], 'x', cx - 340, cx + 340); a.box(cx - 340, yc - 60, H - 140, cx + 340, yc + 140, H - 120);   // cap
  a.rect(cx - 340, yc - 60, cx + 340, yc + 140, 'EQUIP-HIDDEN');
  a.log('Added the concrete footing, the steel spine with base-plate bolts, ' + n + ' stacked sign panels with alternating arrow heads, pictograms, text bars and fixings, and the sloped cap (plan and 3D).');
}

/* ---------- hospital emergency entrance canopy ---------- */
function emergCanopy(a, name) {
  const { X0, X1, YF, YB, W, D, H, cx } = a, nP = num(name, /(\d) door pairs?/, 1), wt = 300, yw = YB - wt, dh = 2400, thr = 150;
  const gap = (W - nP * 2000) / (nP + 1);
  // building wall with door openings
  const xs = []; for (let p = 0; p < nP; p++) xs.push([X0 + gap + p * (2000 + gap), X0 + gap + p * (2000 + gap) + 2000]);
  let xp = X0; for (const [o0, o1] of xs) { a.box(xp, yw, 0, o0, YB, H); xp = o1; } a.box(xp, yw, 0, X1, YB, H);
  for (const [o0, o1] of xs) {
    a.box(o0, yw, dh + 100, o1, YB, H - 0.01); a.box(o0, yw + 40, thr, o1, yw + 100, thr + 30);
    gframe(a, 'x', o0, o1, dh, dh + 100, yw + 90, yw + 140, 40, true);
    for (const [la, lb, off] of [[o0 + 20, o0 + 1000, 0], [o0 + 1000 - 12, o1 - 20, 55]]) { gframe(a, 'x', la, lb, thr + 30, dh - 10, yw + 100 + off, yw + 150 + off, 70); a.xcyl(la + 80, la + 140, yw + 100 + off - 8, 1000, 16, 8); }
    a.box(o0 - 30, yw - 6, thr, o0 + 30, yw, dh + 100); a.box(o1 - 30, yw - 6, thr, o1 + 30, yw, dh + 100);
    a.rect(o0, yw, o1, YB, 'EQUIP-DETAIL'); a.line(o0 + 1000, yw, o0 + 1000, YB, 'EQUIP-DETAIL');
    a.box(o0 - 10, yw - 520, 0, o1 + 10, yw, thr);                                                                                 // landing
  }
  a.rect(X0, yw, X1, YB);
  // ramp up to the threshold in front of the first door pair
  const [r0, r1] = xs[nP - 1]; const rl = 2200;
  wedge(a, [[r0 - 150, yw - 520 - rl], [r1 + 150, yw - 520 - rl], [r1 + 150, yw - 520], [r0 - 150, yw - 520]], 0, (x, y) => thr * mn(1, (y - (yw - 520 - rl)) / rl));
  a.rect(r0 - 150, yw - 520 - rl, r1 + 150, yw - 520, 'EQUIP-DETAIL'); a.line(r0, yw - 520 - rl + 300, r0, yw - 560, 'EQUIP-SWING'); a.line((r0 + r1) / 2, yw - 520 - rl + 300, (r0 + r1) / 2, yw - 560, 'EQUIP-SWING');
  // roof, fascia and sign
  const rz = H - 520;
  a.box(X0, YF + 60, rz, X1, yw, rz + 220); a.box(X0, YF + 60, rz + 220, X1, YF + 220, H); a.box(X0, YF + 60, rz + 220, X0 + 160, yw, H - 120); a.box(X1 - 160, YF + 60, rz + 220, X1, yw, H - 120);
  a.box(X0, YF + 60, rz - 380, X1, YF + 220, rz);                                                                                 // fascia sign band
  const sw = mn(W * 0.8, 6000) / 2, sy = YF + 60;
  a.box(cx - sw, sy - 6, rz - 340, cx + sw, sy, rz - 40);                                                                         // sign plate
  a.box(cx - sw + 60, sy - 14, rz - 270, cx - sw + 300, sy - 6, rz - 100); a.box(cx - sw + 150, sy - 14, rz - 300, cx - sw + 210, sy - 6, rz - 70);   // cross
  const lx0 = cx - sw + 420, lw = (2 * sw - 480) / 9;
  for (let i = 0; i < 9; i++) { const x = lx0 + i * lw; a.box(x, sy - 14, rz - 280, x + 40, sy - 6, rz - 100); a.box(x + 40, sy - 14, i % 2 ? rz - 140 : rz - 280, x + lw - 60, sy - 6, i % 2 ? rz - 100 : rz - 240); a.box(x + 40, sy - 14, rz - 200, x + lw - 100, sy - 6, rz - 170); }
  for (let i = 0; i < 6; i++) { const x = X0 + 400 + (i * (W - 800)) / 5; a.cyl(x, (YF + yw) / 2, rz - 14, rz, 90, 14); }                // under-canopy lights
  for (const s of [-1, 1]) {
    const x = cx + s * (W / 2 - 500), y = YF + 450;
    a.cyl(x, y, 40, rz - 5, 150, 20); a.cyl(x, y, 0, 40, 260, 20); a.cyl(x, y, rz - 40, rz, 220, 20);
    a.box(x - 130, y - 130, rz - 420, x + 130, yw - 100, rz - 380);
    a.circ(x, y, 150); a.circ(x, y, 260, 'EQUIP-HIDDEN');
  }
  for (const [x, y] of [[X0 + 250, YF + 250], [X1 - 250, YF + 250], [cx - 1200, YF + 250], [cx + 1200, YF + 250]]) { a.cyl(x, y, 0, 950, 90, 12); a.ell(x, y, 950, 90, 90, 40, 12, 5); a.cyl(x, y, 700, 760, 94, 12); a.circ(x, y, 90, 'EQUIP-DETAIL'); }
  a.rect(X0, YF, X1, yw, 'EQUIP-HIDDEN');
  a.log('Added the building wall with door openings, ' + nP + ' glazed sliding door pair(s) with transoms, the landing and ramp, the canopy roof with fascia and sign band, two columns with beams, canopy lights and bollards (plan and 3D).');
}

/* ---------- hospital rooftop helipad ---------- */
function helipad(a) {
  const { X0, X1, YF, YB, W, D, H, cx, cy } = a, zd0 = H * 0.65, zd1 = zd0 + 200, m = 650;
  a.box(X0 + m, YF + m, zd0, X1 - m, YB - m, zd1);                                                                               // raised deck
  const ex0 = X0 + m, ex1 = X1 - m, ey0 = YF + m, ey1 = YB - m;
  const nL = 5;
  for (let i = 0; i < nL; i++) for (let j = 0; j < nL; j++) { const x = ex0 + 400 + (i * (ex1 - ex0 - 800)) / (nL - 1), y = ey0 + 400 + (j * (ey1 - ey0 - 800)) / (nL - 1); a.cyl(x, y, 0, zd0 - 300, 100, 10); a.box(x - 220, y - 220, zd0 - 360, x + 220, y + 220, zd0 - 300); a.circ(x, y, 100, 'EQUIP-HIDDEN'); }   // supports
  for (let i = 0; i < nL; i++) { const x = ex0 + 400 + (i * (ex1 - ex0 - 800)) / (nL - 1); a.box(x - 80, ey0, zd0 - 300, x + 80, ey1, zd0); const y = ey0 + 400 + (i * (ey1 - ey0 - 800)) / (nL - 1); a.box(ex0, y - 70, zd0 - 240, ex1, y + 70, zd0 - 120); }
  for (const s of [0, 1]) for (let k = 0; k < nL - 1; k++) { const x0_ = ex0 + 400 + (k * (ex1 - ex0 - 800)) / (nL - 1), x1_ = ex0 + 400 + ((k + 1) * (ex1 - ex0 - 800)) / (nL - 1); a.tube([[x0_, ey0 + 400, 100], [x1_, ey0 + 400, zd0 - 300]].map((p, q) => (s ? [p[0], p[1], q ? 100 : zd0 - 300] : p)), [28, 28], 6); }   // bracing
  // markings: ring, inner ring, H
  const R = (ex1 - ex0) * 0.42;
  lathe(a, 'z', cx, cy, [[R - 300, zd1], [R, zd1], [R, zd1 + 14], [R - 300, zd1 + 14]], 72);
  lathe(a, 'z', cx, cy, [[R - 560, zd1], [R - 500, zd1], [R - 500, zd1 + 10], [R - 560, zd1 + 10]], 72);
  const hh = R * 0.42, hw = R * 0.3, st = hh * 0.17;
  a.box(cx - hw, cy - hh, zd1, cx - hw + st, cy + hh, zd1 + 14); a.box(cx + hw - st, cy - hh, zd1, cx + hw, cy + hh, zd1 + 14); a.box(cx - hw, cy - st / 2, zd1, cx + hw, cy + st / 2, zd1 + 14);
  for (let k = 0; k < 12; k++) { const t = (TAU * k) / 12; a.box(cx + Math.cos(t) * (R - 150) - 130, cy + Math.sin(t) * (R - 150) - 40, zd1, cx + Math.cos(t) * (R - 150) + 130, cy + Math.sin(t) * (R - 150) + 40, zd1 + 8); }
  // edge lights
  const nl = 7;
  for (let i = 0; i <= nl; i++) for (const [x, y] of [[ex0 + 120 + (i * (ex1 - ex0 - 240)) / nl, ey0 + 120], [ex0 + 120 + (i * (ex1 - ex0 - 240)) / nl, ey1 - 120], [ex0 + 120, ey0 + 120 + (i * (ey1 - ey0 - 240)) / nl], [ex1 - 120, ey0 + 120 + (i * (ey1 - ey0 - 240)) / nl]]) { a.ell(x, y, zd1, 70, 70, 40, 8, 3); a.circ(x, y, 70, 'EQUIP-DETAIL'); }
  // safety net frame
  const fx0 = X0 + 180, fx1 = X1 - 180, fy0 = YF + 180, fy1 = YB - 180, np = 11, zl = zd1 - 60, zu = zd1 + 330;
  const side = (ax, ay, bx, by) => {
    const L = Math.hypot(bx - ax, by - ay), n = Math.round(L / 1200);
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n; a.box(x - 35, y - 35, zd0 - 60, x + 35, y + 35, zu); a.circ(x, y, 35, 'EQUIP'); }
    a.tube([[ax, ay, zl + 130], [bx, by, zl + 130]], [22, 22], 8); a.tube([[ax, ay, zu - 22], [bx, by, zu - 22]], [24, 24], 8);
  };
  side(fx0, fy0, fx1, fy0); side(fx0, fy1, fx1, fy1); side(fx0, fy0, fx0, fy1); side(fx1, fy0, fx1, fy1);
  a.box(fx0, fy0, zl - 6, fx1, ey0, zl + 6); a.box(fx0, ey1, zl - 6, fx1, fy1, zl + 6); a.box(fx0, ey0, zl - 6, ex0, ey1, zl + 6); a.box(ex1, ey0, zl - 6, fx1, ey1, zl + 6);   // net
  for (let i = 0; i <= 24; i++) { const x = fx0 + (i * (fx1 - fx0)) / 24; a.box(x - 8, fy0, zl + 6, x + 8, ey0, zl + 14); a.box(x - 8, ey1, zl + 6, x + 8, fy1, zl + 14); const y = fy0 + (i * (fy1 - fy0)) / 24; a.box(fx0, y - 8, zl + 6, ex0, y + 8, zl + 14); a.box(ex1, y - 8, zl + 6, fx1, y + 8, zl + 14); }
  // windsock mast at one corner
  const mxp = fx0 + 120, myp = fy1 - 120;
  a.cyl(mxp, myp, zd0 - 60, H - 190, 40, 12); a.box(mxp - 120, myp - 120, zd0 - 60, mxp + 120, myp + 120, zd0 - 40);
  a.tube([[mxp, myp, H - 190], [mxp + 40, myp, H - 180]], [26, 26], 8);
  a.tube([[mxp + 40, myp, H - 180], [mxp + 700, myp, H - 220]], [105, 38], 14);
  for (const f of [0.25, 0.5, 0.75]) { const x = mxp + 40 + 660 * f; a.tube([[x - 12, myp, H - 180 - 40 * f], [x + 12, myp, H - 180 - 40 * f]], [105 - 67 * f + 6, 105 - 67 * f + 6], 14); }
  a.circ(mxp, myp, 40);
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.rect(ex0, ey0, ex1, ey1); a.circ(cx, cy, R); a.circ(cx, cy, R - 300, 'EQUIP-DETAIL'); a.circ(cx, cy, R - 530, 'EQUIP-DETAIL');
  a.rect(cx - hw, cy - hh, cx - hw + st, cy + hh); a.rect(cx + hw - st, cy - hh, cx + hw, cy + hh); a.rect(cx - hw + st, cy - st / 2, cx + hw - st, cy + st / 2); a.rect(fx0, fy0, fx1, fy1, 'EQUIP-DETAIL');
  a.log('Added the raised deck on a column and beam grid with bracing, the touchdown ring and painted H in relief, edge lights, the perimeter net frame on posts with two rails and a net, and a windsock mast (plan and 3D).');
}

export default [
  [/construction site hoarding/i, hoarding],
  [/construction site sliding gate/i, sliding],
  [/construction site swing gate/i, swing],
  [/covered walkway/i, walkway],
  [/culvert headwall/i, culvert],
  [/curb and gutter section/i, curbGutterSection],
  [/curb and gutter profile/i, kerbChannel],
  [/curb profile, vertical/i, kerbVertical],
  [/curb inlet/i, curbInlet],
  [/curbside departures canopy/i, curbCanopy],
  [/cycle stand, Sheffield/i, sheffield],
  [/^Generic deck, /i, deck],
  [/drive-through canopy/i, driveCanopy],
  [/drop inlet/i, dropInlet],
  [/dumpster enclosure/i, dumpsterEnc],
  [/exterior stair, 3 steps/i, stair],
  [/^Generic flagpole, 9 m/i, flagpole],
  [/^Generic garden fountain, wall/i, wallFountain],
  [/^Generic fountain, /i, fountain],
  [/^Generic gate, /i, gardenGate],
  [/glazed entrance vestibule/i, vestibule],
  [/gravel parking space/i, gravelSpace],
  [/guard booth/i, guardBooth],
  [/^Generic hedge/i, hedge],
  [/accessible ramp with handrails/i, ramp],
  [/wayfinding totem/i, totem],
  [/emergency entrance canopy/i, emergCanopy],
  [/rooftop helipad/i, helipad],
];

/* ---------- curbside departures canopy ---------- */
function curbCanopy(a) {
  const { X0, X1, YF, YB, W, D, H } = a, nBay = Math.max(2, Math.round(W / 6000)), zr = H - 650, cs = 280;
  const xs = Array.from({ length: nBay + 1 }, (_, i) => X0 + 600 + (i * (W - 1200)) / nBay), yF = YF + 450, yR = YB - 350;
  a.box(X0, YF, 0, X1, YF + 300, 150);                                                                                           // curb strip
  a.line(X0, YF + 300, X1, YF + 300);
  for (const x of xs) for (const [y, big] of [[yF, 1], [yR, 0]]) {
    lathe(a, 'z', x, y, [[0, 0], [190, 0], [190, 30], [cs / 2, 30], [cs / 2, zr], [0, zr]], 20);
    for (const [dx, dy] of [[-140, -140], [140, -140], [-140, 140], [140, 140]]) a.cyl(x + dx, y + dy, 30, 52, 11, 6);
    a.circ(x, y, cs / 2); a.circ(x, y, 190, 'EQUIP-HIDDEN');
    if (big) a.box(x - 30, y - cs / 2, zr - 400, x + 30, y + cs / 2, zr);                                                        // bracket
  }
  for (const x of xs) a.box(x - 120, yF - 200, zr, x + 120, yR + 200, zr + 260);                                                  // main rafters (y)
  a.box(X0 + 80, yF - 160, zr, X1 - 80, yF + 160, zr + 260); a.box(X0 + 80, yR - 160, zr, X1 - 80, yR + 160, zr + 260);          // edge beams
  a.box(X0, YF, zr + 260, X1, YB, zr + 320);                                                                                      // roof deck
  a.box(X0, YF, zr + 320, X1, YF + 90, H - 120); a.box(X0, YB - 90, zr + 320, X1, YB, H - 120); a.box(X0, YF, zr + 320, X0 + 90, YB, H - 120); a.box(X1 - 90, YF, zr + 320, X1, YB, H - 120);   // parapet
  a.box(X0, YF, H - 120, X1, YF + 140, H); a.box(X0, YB - 140, H - 120, X1, YB, H);                                               // parapet cap
  a.box(X0, YF + 30, zr - 380, X1, YF + 110, zr + 260); a.box(X0 + 200, YF + 12, zr - 300, X1 - 200, YF + 30, zr + 120);       // fascia band + lit strip
  for (let x = X0 + 1000; x + 1400 < X1 - 400; x += 2000) a.box(x, YF + 6, zr - 260, x + 1400, YF + 12, zr + 80);                        // lit panels
  for (let x = X0 + 400; x < X1 - 300; x += 1500) a.cyl(x, YF + 650, zr - 8, zr, 80, 12);                                         // downlights
  for (const x of [X0 + 60, X1 - 60]) { gframe(a, 'y', YF + 120, yR - 100, 1000, zr - 360, x - 50, x + 50, 60); for (let y = YF + 120 + (yR - 100 - YF - 120) / 3; y < yR - 100; y += (yR - 100 - YF - 120) / 3) a.box(x - 30, y - 18, 1000, x + 30, y + 18, zr - 360); a.line(x, YF + 120, x, yR - 100, 'EQUIP-DETAIL'); }   // glazed edge screens
  for (let x = X0 + 3000; x < X1 - 1500; x += 6000) a.box(x - 30, yF + 200, zr - 100, x + 30, yF + 260, zr);
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.line(X0, yF, X1, yF, 'EQUIP-DETAIL'); a.line(X0, yR, X1, yR, 'EQUIP-DETAIL');
  for (const x of xs) a.line(x, yF, x, yR, 'EQUIP-DETAIL');
  a.log('Added the curb strip, steel columns on base plates every 6 m, rafters and edge beams, the roof deck with parapet and cap, the lit fascia band and panels, downlights and glazed end screens (plan and 3D).');
}
