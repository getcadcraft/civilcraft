/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-mech.mjs - real 3D and plan for the older "mechanical" Library items that were published as plain boxes (2026-12-16):
 * air diffusers, grilles and registers, duct dampers, a duct silencer, access doors, thermostats and sensors, and pipe valves.
 * One builder per type, sized from the body box (a.W, a.D, a.H); the name picks the variant. Original generic geometry (mm, z up, plan front at -Y).
 */
const mn = Math.min, mx = Math.max, PI = Math.PI;
const clamp = (v, lo, hi) => mx(lo, mn(hi, v));

/** A convex solid from two end polygons (3D points, same count); triangles are turned to face away from the centre. */
function solid(a, A, B) {
  const n = A.length, c = [0, 0, 0];
  for (const p of [...A, ...B]) for (let k = 0; k < 3; k++) c[k] += p[k] / (2 * n);
  const out = [];
  const put = (p, q, r) => {
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    out.push(nx * (p[0] - c[0]) + ny * (p[1] - c[1]) + nz * (p[2] - c[2]) >= 0 ? [p, q, r] : [p, r, q]);
  };
  for (let i = 1; i < n - 1; i++) { put(A[0], A[i], A[i + 1]); put(B[0], B[i], B[i + 1]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; put(A[i], A[j], B[j]); put(A[i], B[j], B[i]); }
  a.add(out);
}
/** Extrude a convex outline given as [y, z] points along X from x0 to x1. */
const xext = (a, x0, x1, pts) => solid(a, pts.map((p) => [x0, p[0], p[1]]), pts.map((p) => [x1, p[0], p[1]]));
/** A flat blade (parallelogram or lens) in the Y-Z plane, centre (yc, zc), chord len, thickness t, tilted by ang. */
function bladePts(yc, zc, len, t, ang, lens = false) {
  const c = Math.cos(ang), s = Math.sin(ang), dy = c * len / 2, dz = s * len / 2, ny = -s * t / 2, nz = c * t / 2;
  if (lens) { const f = [[-1, 0], [-0.55, 0.9], [0.45, 0.8], [1, 0], [0.45, -0.8], [-0.55, -0.9]]; return f.map(([p, q]) => [yc + c * p * len / 2 - s * q * t, zc + s * p * len / 2 + c * q * t]); }
  return [[yc - dy - ny, zc - dz - nz], [yc + dy - ny, zc + dz - nz], [yc + dy + ny, zc + dz + nz], [yc - dy + ny, zc - dz + nz]];
}

/** Local frame for a flat device: u across, v along the face, w from the mounting side (0) out to the face (T). Mode: xz wall | down ceiling | up floor. */
class L {
  constructor(a, mode) {
    this.a = a; this.mode = mode; this.U = a.W; this.V = mode === 'xz' ? a.H : a.D; this.T = mode === 'xz' ? a.D : a.H;
  }
  m(u, v, w) {
    const a = this.a;
    if (this.mode === 'xz') return [a.X0 + u, a.YB - w, a.Z0 + v];
    if (this.mode === 'down') return [a.X0 + u, a.YF + v, a.Z1 - w];
    return [a.X0 + u, a.YF + v, a.Z0 + w];
  }
  box(u0, v0, w0, u1, v1, w1) { const p = this.m(u0, v0, w0), q = this.m(u1, v1, w1); this.a.box(mn(p[0], q[0]), mn(p[1], q[1]), mn(p[2], q[2]), mx(p[0], q[0]), mx(p[1], q[1]), mx(p[2], q[2])); return this; }
  cyl(u, v, w0, w1, r, seg = 12) { this.a.tube([this.m(u, v, w0), this.m(u, v, w1)], [r, r], seg); return this; }
  cone(u, v, w0, w1, r0, r1, seg = 16) { this.a.tube([this.m(u, v, w0), this.m(u, v, w1)], [r0, r1], seg); return this; }
  tube(pts, rads, seg = 8) { this.a.tube(pts.map((p) => this.m(...p)), rads, seg); return this; }
  ell(u, v, w, ru, rv, rw, nu = 14, nv = 8) { const p = this.m(u, v, w); if (this.mode === 'xz') this.a.ell(p[0], p[1], p[2], ru, rw, rv, nu, nv); else this.a.ell(p[0], p[1], p[2], ru, rv, rw, nu, nv); return this; }
  /** Extrude a convex outline of [v, w] points along u from u0 to u1. */
  ext(u0, u1, pts) { solid(this.a, pts.map(([v, w]) => this.m(u0, v, w)), pts.map(([v, w]) => this.m(u1, v, w))); return this; }
  /** A round rim: a tube bent into a circle (radius r, tube radius t) at depth w, centred on (u, v). */
  torus(u, v, w, r, t, n = 30, seg = 6) { const pts = []; for (let k = 0; k <= n; k++) { const q = (k % n) * 2 * PI / n; pts.push([u + Math.cos(q) * r, v + Math.sin(q) * r, w]); } return this.tube(pts, pts.map(() => t), seg); }
  ring(u0, v0, u1, v1, w0, w1, t) { return this.box(u0, v0, w0, u1, v0 + t, w1).box(u0, v1 - t, w0, u1, v1, w1).box(u0, v0 + t, w0, u0 + t, v1 - t, w1).box(u1 - t, v0 + t, w0, u1, v1 - t, w1); }
  /** Plan helpers: only meaningful where the face is seen from above. */
  get flat() { return this.mode !== 'xz'; }
  px(u) { return this.a.X0 + u; }
  py(v) { return this.a.YF + v; }
}
const modeFor = (a) => (a.D <= a.H * 1.05 && a.D < a.W ? 'xz' : a.Z0 > 1000 ? 'down' : 'up');

/* ------------------------------------------------------------------ air terminals */

function squareDiffuser(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T, m = mn(U, V);
  const ft = clamp(T * 0.1, 2.5, 7), bw = clamp(m * 0.055, 8, 20), tall = T > 60;
  const neckR = m * 0.3, shelf = tall ? T * 0.5 : 0;
  a.outline();
  l.ring(0, 0, U, V, T - ft, T - 0.5, bw);                                    // face frame
  const iw = bw * 0.8;
  if (tall) { l.cyl(U / 2, V / 2, 0, shelf, neckR, 28); l.cyl(U / 2, V / 2, shelf * 0.8, shelf, neckR * 1.12, 28); l.box(iw, iw, shelf - 3, U - iw, V - iw, shelf); l.ring(iw, iw, U - iw, V - iw, shelf, T - ft, 3); }
  else { l.box(iw, iw, 0, U - iw, V - iw, 3); l.ring(iw, iw, U - iw, V - iw, 0, T - ft, 2.5); }
  const n = 5, run = (m / 2 - bw);
  const rise = (T - ft - (tall ? shelf : 0)) * 1.5;
  const rings = [];
  for (let k = 0; k < n; k++) {
    const ins = bw + (k + 0.55) * run / (n + 0.4), thick = clamp(m * 0.03, 5, 12);
    const w1 = T - ft * 0.5 - (k * rise / n) * 0.6, w0 = w1 - ft * 1.4;
    rings.push([ins, w0, w1]);
    l.ring(ins, ins * (V / U > 0.99 ? 1 : V / U), U - ins, V - ins * (V / U), w0, w1, thick);
    a.rect(a.X0 + ins, a.YF + ins, a.X1 - ins, a.YB - ins, 'EQUIP-DETAIL');
  }
  const c0 = bw + (n + 0.4) * run / (n + 0.4);
  l.box(c0 - 4, c0 - 4, T - ft - rise * 0.75, U - c0 + 4, V - c0 + 4, T - ft - rise * 0.75 + ft * 1.4);                 // centre plate
  for (let k = 0; k < n - 1; k++) {                                                          // spokes tie each ring to the next
    const ia = rings[k][0], ib = rings[k + 1][0], wa = (rings[k][1] + rings[k][2]) / 2;
    for (const [u, v, su, sv] of [[U / 2, ia, 1, 0], [U / 2, V - ib, 1, 0], [ia, V / 2, 0, 1], [U - ib, V / 2, 0, 1]]) {
      if (su) l.box(u - 4, v - 0.1, wa - 2, u + 4, v + 0.1 + (ib - ia) * (v < V / 2 ? 1 : -1), wa + 2);
      else l.box(u - 0.1, v - 4, wa - 2, u + 0.1 + (ib - ia) * (u < U / 2 ? 1 : -1), v + 4, wa + 2);
    }
  }
  for (const [u, v] of [[bw / 2, bw / 2], [U - bw / 2, bw / 2], [bw / 2, V - bw / 2], [U - bw / 2, V - bw / 2]]) { l.cyl(u, v, T - ft, T, clamp(bw * 0.25, 2, 4.5), 10); a.circ(a.X0 + u, a.YF + v, clamp(bw * 0.25, 2, 4.5), 'EQUIP-DETAIL'); }
  a.line(a.X0, a.YF, a.X1, a.YB, 'EQUIP-DETAIL'); a.line(a.X0, a.YB, a.X1, a.YF, 'EQUIP-DETAIL');
  if (tall) a.circ(a.cx, a.cy, neckR, 'EQUIP-HIDDEN');
  a.log('Added the face frame, five stepped cone rings tied by spokes, the centre plate, the round neck collar and corner screws (plan and 3D).');
}

function gridFace(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T;
  const isRet = /return|exhaust/i.test(name), isReg = /register/i.test(name), dbl = !isRet;
  const ft = clamp(T * 0.14, 3, 8), bw = clamp(mn(U, V) * 0.05, 7, 20);
  a.outline();
  l.ring(0, 0, U, V, T - ft, T - 0.6, bw); a.rect(a.X0 + bw, a.YF + bw, a.X1 - bw, a.YB - bw, 'EQUIP-DETAIL');
  const wTop = T - ft, bh = clamp(T * 0.4, 8, 30);
  const nb = clamp(Math.round((V - 2 * bw) / (isRet ? 14 : isReg ? 11 : 17)), 5, 40), pv = (V - 2 * bw) / nb, tb = 2.2;
  for (let i = 0; i < nb; i++) {                                                           // front blades (set at 45 deg) run along the width
    const vc = bw + pv * (i + 0.5), dv = bh / 2 * (isRet ? 1 : 0.8);
    l.ext(bw, U - bw, [[vc - dv, wTop - bh], [vc - dv + tb, wTop - bh], [vc + dv + tb, wTop], [vc + dv, wTop]]);
    a.line(a.X0 + bw, a.YF + vc, a.X1 - bw, a.YF + vc, 'EQUIP-DETAIL');
  }
  const wRear = wTop - bh;
  if (dbl) {                                                                              // rear vertical deflectors
    const nv = clamp(Math.round((U - 2 * bw) / (isReg ? 20 : 30)), 6, 50), pu = (U - 2 * bw) / nv, rh = clamp(bh * 0.7, 5, 20);
    for (let i = 0; i < nv; i++) { const u = bw + pu * (i + 0.5); l.box(u - 1.1, bw, wRear - rh, u + 1.1, V - bw, wRear); }
  } else {                                                                                // return: a back damper of opposed blades and a core frame
    const nd = clamp(Math.round((U - 2 * bw) / 55), 4, 14), pu = (U - 2 * bw) / nd;
    for (let i = 0; i < nd; i++) { const u = bw + pu * (i + 0.5); l.ext(u - pu * 0.45, u + pu * 0.45, [[bw, wRear - 4], [V - bw, wRear - 4], [V - bw, wRear - 6.5], [bw, wRear - 6.5]]); }
    l.ring(bw, bw, U - bw, V - bw, wRear - 8, wRear - 3, 3);
  }
  if (T > 60) {                                                                            // duct boot behind the face
    const wb = wRear - (dbl ? 20 : 10);
    l.ring(bw * 1.4, bw * 1.4, U - bw * 1.4, V - bw * 1.4, 0, wb, 3);
    a.rect(a.X0 + bw * 1.4, a.YF + bw * 1.4, a.X1 - bw * 1.4, a.YB - bw * 1.4, 'EQUIP-HIDDEN');
  } else {
    l.ring(bw * 0.4, bw * 0.4, U - bw * 0.4, V - bw * 0.4, wRear - 6, wTop - 1, 2.5);          // mounting lip
  }
  if (isReg) {                                                                             // register: a slide lever for the damper behind the face
    const lu = bw + 18, lv = V / 2;
    l.box(lu - 3, bw + 4, T - ft - 1, lu + 3, V - bw - 4, T - ft + 1.2); l.cyl(lu, lv, T - ft, T - 0.2, 5, 12); a.circ(a.X0 + lu, a.YF + lv, 5, 'EQUIP-DETAIL');
  }
  const sn = clamp(Math.round(U / 150), 2, 6);
  for (let i = 0; i < sn; i++) for (const v of [bw / 2, V - bw / 2]) { const u = bw + (U - 2 * bw) * (i + 0.5) / sn; l.cyl(u, v, T - ft, T - 0.2, clamp(bw * 0.2, 1.6, 3.5), 8); }
  a.log('Added the face frame, ' + (dbl ? 'angled front blades with rear deflectors' : 'angled fixed blades with a back damper') + (T > 60 ? ', the duct boot' : ', the mounting lip') + (isReg ? ', the damper lever' : '') + ' and fixing screws (plan and 3D).');
}

function roundDiffuser(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T, R = mn(U, V) / 2, cu = U / 2, cv = V / 2;
  const exhaust = /exhaust/i.test(name), ft = clamp(T * 0.08, 2.5, 8), tr = clamp(R * 0.014, 1.6, 4);
  a.circ(a.cx, a.cy, R); a.circ(a.cx, a.cy, R * 0.9, 'EQUIP-DETAIL');
  l.torus(cu, cv, T - tr * 1.1, R - tr * 1.05, tr * 1.05, 44, 8);                          // trim rim
  if (!exhaust) {
    const neck = R * 0.42, h1 = T * 0.4, wf = T * 0.74;
    l.cyl(cu, cv, 0, h1, neck, 30); l.cyl(cu, cv, h1 * 0.85, h1, neck * 1.1, 30);          // collar with a bead
    l.cone(cu, cv, h1, wf, neck, R * 0.86, 36);                                            // flare (the back cone)
    const wc = T - ft * 1.4, rf = R * 0.86, rc = R * 0.2, lineR = (w) => rf - (rf - rc) * (w - wf) / (wc - wf);
    for (let k = 0; k < 4; k++) {                                                           // stepped louver cones under the flare, each a stack of rims
      const w1 = wf + (wc - wf) * (k + 0.8) / 4.6;
      for (let q = 0; q < 3; q++) l.torus(cu, cv, w1 - q * 2.2, lineR(w1) - q * R * 0.03 + R * 0.04, tr, 36, 6);
      a.circ(a.cx, a.cy, lineR(w1) + R * 0.04, 'EQUIP-DETAIL');
    }
    for (let k = 0; k < 8; k++) {
      const ang = k * PI / 4 + 0.2, c = Math.cos(ang), sn = Math.sin(ang);
      l.tube([[cu + c * rf, cv + sn * rf, wf], [cu + c * rc, cv + sn * rc, wc]], [2.2, 2.2], 6);           // spoke along the cone line
      l.tube([[cu + c * rf, cv + sn * rf, wf], [cu + c * (R - tr * 1.05), cv + sn * (R - tr * 1.05), T - tr * 1.1]], [1.8, 1.8], 6);   // outer skirt tie to the rim
    }
    l.cone(cu, cv, wf, T - ft * 1.4, R * 0.3, R * 0.2, 24); l.cone(cu, cv, T - ft * 1.4, T - ft * 0.8, R * 0.2, R * 0.2, 24);   // centre cone
    a.circ(a.cx, a.cy, neck, 'EQUIP-HIDDEN');
  } else {                                                                                  // round exhaust register: concentric ring louvers over a back cone
    const nr = 5;
    for (let k = 1; k <= nr; k++) { const r = R * (0.12 + k * 0.16); l.torus(cu, cv, T - ft - (k % 2 ? 0 : 2), r, tr * 0.9, 36, 6); l.torus(cu, cv, T * 0.55 - (k % 2) * 2, r - 2, tr * 0.7, 36, 6); a.circ(a.cx, a.cy, r, 'EQUIP-DETAIL'); }
    l.cone(cu, cv, 0, T * 0.35, R * 0.45, R * 0.82, 32); l.cone(cu, cv, T * 0.35, T * 0.4, R * 0.82, R * 0.82, 32);
    for (let k = 0; k < 4; k++) { const ang = k * PI / 2 + PI / 4; l.tube([[cu, cv, T * 0.55], [cu + Math.cos(ang) * R * 0.94, cv + Math.sin(ang) * R * 0.94, T * 0.55]], [1.8, 1.8], 6); l.tube([[cu, cv, T - ft], [cu + Math.cos(ang) * (R - tr), cv + Math.sin(ang) * (R - tr), T - ft]], [1.4, 1.4], 6); l.tube([[cu + Math.cos(ang) * R * 0.94, cv + Math.sin(ang) * R * 0.94, T * 0.55], [cu + Math.cos(ang) * (R - tr), cv + Math.sin(ang) * (R - tr), T - tr * 1.1]], [1.6, 1.6], 6); }
    l.cone(cu, cv, T * 0.4, T - ft, R * 0.12, R * 0.12, 16);
    a.circ(a.cx, a.cy, R * 0.45, 'EQUIP-HIDDEN');
  }
  for (let k = 0; k < 4; k++) { const ang = k * PI / 2, r = R * 0.9; l.cyl(cu + Math.cos(ang) * r, cv + Math.sin(ang) * r, T - ft, T - 0.2, clamp(R * 0.025, 1.6, 3.5), 8); }
  a.line(a.cx - R, a.cy, a.cx + R, a.cy, 'EQUIP-DETAIL'); a.line(a.cx, a.cy - R, a.cx, a.cy + R, 'EQUIP-DETAIL');
  a.log(exhaust ? 'Added the trim rim, the back cone, five concentric louver rings, cross ties and screws (plan and 3D).' : 'Added the trim rim, the neck collar with bead, the flare, four stepped louver cones, spokes and screws (plan and 3D).');
}

function linearDiffuser(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T;
  const slots = /slot/i.test(name) ? 2 : 1, ft = clamp(T * 0.12, 3, 6), bw = clamp(V * 0.12, 6, 14);
  a.outline();
  l.ring(0, 0, U, V, T - ft, T - 0.5, bw); a.rect(a.X0 + bw, a.YF + bw, a.X1 - bw, a.YB - bw, 'EQUIP-DETAIL');
  const mid = slots === 2 ? V / 2 : -1; if (slots === 2) { l.box(bw, mid - 4, T - ft, U - bw, mid + 4, T - 0.5); }
  const sw = (V - 2 * bw - (slots === 2 ? 8 : 0)) / slots, bh = clamp(T * 0.5, 6, 30);
  for (let s = 0; s < slots; s++) {
    const v0 = bw + s * (sw + (slots === 2 ? 8 : 0)), n = clamp(Math.round((U - 2 * bw) / 70), 6, 30), pu = (U - 2 * bw) / n;
    for (let i = 0; i < n; i++) {
      const u = bw + pu * (i + 0.5), ang = (i % 2 ? 1 : -1) * 0.35;
      l.ext(u - pu * 0.42, u + pu * 0.42, [[v0 + sw * (0.5 - 0.4 * (ang < 0 ? 1 : -1)) - 1, T - ft - bh], [v0 + sw * (0.5 - 0.4 * (ang < 0 ? 1 : -1)) + 1.4, T - ft - bh], [v0 + sw * (0.5 + 0.4 * (ang < 0 ? 1 : -1)) + 1.4, T - ft], [v0 + sw * (0.5 + 0.4 * (ang < 0 ? 1 : -1)) - 1, T - ft]]);
      l.box(u + pu * 0.44, v0, T - ft - bh, u + pu * 0.44 + 2, v0 + sw, T - ft);
    }
    a.rect(a.X0 + bw, a.YF + v0 + 2, a.X1 - bw, a.YF + v0 + sw - 2, 'EQUIP-DETAIL');
    for (let i = 0; i <= n; i += 2) { const x = a.X0 + bw + i * pu; a.line(x, a.YF + v0 + 2, x, a.YF + v0 + sw - 2, 'EQUIP-DETAIL'); }
  }
  const wp = T - ft - bh;                                                                    // plenum above the slots
  l.box(bw * 0.7, bw * 0.7, T * 0.08, U - bw * 0.7, V - bw * 0.7, wp);
  l.box(bw * 0.7, bw * 0.7, wp - 3, U - bw * 0.7, V - bw * 0.7, wp);
  const sp = clamp(Math.round(U / 450), 2, 4);
  if (T > 70) for (let i = 0; i < sp; i++) { const u = U * (i + 0.5) / sp; l.cyl(u, V / 2, 0, T * 0.45, V * 0.28, 22); a.circ(a.X0 + u, a.YF + V / 2, V * 0.28, 'EQUIP-HIDDEN'); }
  for (const u of [bw / 2, U - bw / 2, U / 2]) for (const v of [bw / 2, V - bw / 2]) l.cyl(u, v, T - ft, T - 0.2, clamp(bw * 0.2, 1.5, 3), 8);
  l.box(0, bw, T - ft * 2, 6, V - bw, T - 0.5); l.box(U - 6, bw, T - ft * 2, U, V - bw, T - 0.5);   // end caps
  a.log('Added the frame, ' + slots + (slots === 2 ? ' slots with a centre bar' : ' slot') + ', alternating deflector vanes, the plenum' + (T > 70 ? ' with round inlet spigots' : '') + ' and end caps (plan and 3D).');
}

/* ------------------------------------------------------------------ dampers and silencer */

function boltRow(a, y0, y1, x0, x1, z0, z1, pitch, r) {
  const nx = mx(1, Math.round((x1 - x0) / pitch)), nz = mx(1, Math.round((z1 - z0) / pitch));
  for (let i = 0; i <= nx; i++) for (const z of [z0, z1]) a.ycyl(y0, y1, x0 + (x1 - x0) * i / nx, z, r, 8);
  for (let j = 1; j < nz; j++) for (const x of [x0, x1]) a.ycyl(y0, y1, x, z0 + (z1 - z0) * j / nz, r, 8);
}

function damper(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const fire = /fire/i.test(name), smoke = /smoke/i.test(name), motor = /motorized/i.test(name), vol = /volume/i.test(name);
  const rs = motor ? mn(W * 0.27, 130) : smoke ? mn(W * 0.26, 100) : vol ? clamp(W * 0.14, 24, 46) : 0;
  const sx1 = X1 - rs, sx0 = X0, sw = sx1 - sx0;
  const fo = clamp(mn(sw, H) * 0.07, 9, 26), ts = clamp(mn(sw, H) * 0.012, 2, 4), fl = clamp(D * 0.08, 8, 24), bt = 3.5;
  const ix0 = sx0 + fo + ts, ix1 = sx1 - fo - ts, iz0 = Z0 + fo + ts, iz1 = Z1 - fo - ts, ym = (YF + YB) / 2;
  // sleeve
  a.box(sx0 + fo, YF, Z1 - fo - ts, sx1 - fo, YB, Z1 - fo); a.box(sx0 + fo, YF, Z0 + fo, sx1 - fo, YB, Z0 + fo + ts);
  a.box(sx0 + fo, YF, Z0 + fo + ts, sx0 + fo + ts, YB, Z1 - fo - ts); a.box(sx1 - fo - ts, YF, Z0 + fo + ts, sx1 - fo, YB, Z1 - fo - ts);
  // flanges, with bolts
  const fb = fo + 6;
  for (const [y0, y1, bo0, bo1] of [[YF + 3, YF + 3 + fl, YF, YF + 3], [YB - 3 - fl, YB - 3, YB - 3, YB]]) {
    a.frame(sx0, Z0, sx1, Z1, y0, y1, fb);
    boltRow(a, bo0, bo1, sx0 + fb / 2, sx1 - fb / 2, Z0 + fb / 2, Z1 - fb / 2, clamp(mn(sw, H) * 0.3, 55, 90), 3.2);
  }
  // blades
  const n = clamp(Math.round((iz1 - iz0) / 62), 3, 12), p = (iz1 - iz0) / n, chord = mn(p * 1.1, D * 0.5);
  if (fire && !smoke) {
    // curtain blades stowed in a header at the top, a retaining angle, and a fusible link
    const hh = (iz1 - iz0) * 0.22, ns = clamp(Math.round(hh / 9), 3, 8);
    a.box(ix0, ym - D * 0.3, iz1 - hh - 3, ix1, ym + D * 0.3, iz1 - hh);
    for (let i = 0; i < ns; i++) { const z = iz1 - hh + (hh - 3) * (i + 0.5) / ns; xext(a, ix0, ix1, [[ym - D * 0.25, z - 2.2], [ym + D * 0.25, z - 2.2], [ym + D * 0.25, z + 2.2], [ym - D * 0.25, z + 2.2]]); }
    for (const x of [ix0 + 6, ix1 - 6]) a.box(x - 3, ym - D * 0.3, iz1 - hh - 3, x + 3, ym + D * 0.3, iz1 - 2);
    const lx = (ix0 + ix1) / 2, lz1 = iz1 - hh - 3, lz0 = iz0 + (iz1 - iz0) * 0.4;
    a.tube([[lx, ym, lz1], [lx, ym, lz0]], [1.4, 1.4], 6);
    for (let k = 0; k < 6; k++) a.ell(lx, ym, lz1 - (lz1 - lz0) * (k + 0.5) / 6, 3.6, 3.6, 3.6, 8, 5);
    a.box(lx - 8, ym - 8, lz0 - 8, lx + 8, ym + 8, lz0); a.box(lx - 14, ym - 6, lz0 - 16, lx + 14, ym + 6, lz0 - 8);
    a.frame(sx0 + 3, Z0 + 3, sx1 - 3, Z1 - 3, YF, YF + 3, fb * 0.5);                      // retaining angle
    a.frame(sx0 + 3, Z0 + 3, sx1 - 3, Z1 - 3, YB - 3, YB, fb * 0.5);
    a.box(ix0 + 20, YF + fl + 4, Z1 - fo, ix0 + 20 + mn(70, sw * 0.25), YF + fl + 4 + 40, Z1 - fo + 0.01);
  } else {
    for (let i = 0; i < n; i++) {
      const zc = iz0 + p * (i + 0.5), ang = (vol ? (i % 2 ? 1 : -1) : smoke ? (i % 2 ? 1 : -1) : 1) * (vol ? 0.55 : smoke ? 0.42 : 0.5);
      xext(a, ix0, ix1, bladePts(ym, zc, chord, bt, ang, smoke));
      a.xcyl(ix0 - 1, sx1 - fo + 12, ym, zc, 3.2, 8);                                       // axle
    }
    // linkage: crank arms and a vertical link rod on the +X side
    const xo = sx1 - fo, zl0 = iz0 + p * 0.5, zl1 = iz0 + p * (n - 0.5), ry = ym + chord * 0.3;
    for (let i = 0; i < n; i++) { const zc = iz0 + p * (i + 0.5); a.box(xo + 3, ym - 4, zc - 4, xo + 7, ry + 4, zc + 4); a.xcyl(xo + 7, xo + 11, ry, zc, 3.4, 8); }
    a.box(xo + 11, ry - 3, zl0 - 5, xo + 14, ry + 3, zl1 + 5);
    if (vol) {                                                                                // quadrant and hand lever
      const qz = Z0 + H * 0.62, qy = YB - 30 - mn(70, D * 0.28), r = mn(65, D * 0.32, H * 0.28);
      const sec = []; for (let k = 0; k <= 8; k++) { const t = PI / 2 * k / 8; sec.push([ym - D * 0.2 + Math.sin(t) * r * 0.9, qz - 12 + Math.cos(t) * r * 0.9]); }
      xext(a, xo + 14, xo + 17, [[ym - D * 0.2, qz - 12], ...sec.slice(1)]);
      a.box(xo + 17, ym - D * 0.2 - 4, qz - 16, xo + 21, ym - D * 0.2 + r * 0.9 + 8, qz - 8);
      a.xcyl(xo + 17, xo + 28, ym - D * 0.2, qz - 12, 6, 12);
      for (let k = 0; k <= 8; k += 2) { const t = PI / 2 * k / 8; a.xcyl(xo + 17, xo + 19, ym - D * 0.2 + Math.sin(t) * r * 0.85, qz - 12 + Math.cos(t) * r * 0.85, 1.6, 6); }
    } else {                                                                                  // actuator on the end
      const ah = mn(H * 0.5, 180), aw = mn(D * 0.55, 170), az = (Z0 + Z1) / 2 + (smoke ? 0 : 0);
      a.box(xo + 14, ym - aw / 2 - 6, az - ah / 2 - 10, xo + 17, ym + aw / 2 + 6, az + ah / 2 + 10);   // bracket plate
      a.box(xo + 17, ym - aw / 2, az - ah / 2, X1 - 2, ym + aw / 2, az + ah / 2);
      a.box(xo + 17, ym - aw / 2 + 6, az + ah / 2, X1 - 2, ym + aw / 2 - 6, az + ah / 2 + 8 > Z1 ? Z1 : az + ah / 2 + 8);
      a.xcyl(xo + 17, X1 - 2, ym, az, mn(aw, ah) * 0.18, 16);
      a.ycyl(ym + aw / 2, ym + aw / 2 + 14 > YB ? YB : ym + aw / 2 + 14, X1 - rs * 0.4, az - ah * 0.2, 9, 10);       // cable gland
      a.xcyl(xo + 11, xo + 17, ym, az, 8, 12);
      a.rect(xo + 17, ym - aw / 2, X1 - 2, ym + aw / 2, 'EQUIP');
    }
  }
  a.outline('EQUIP-DETAIL');
  a.rect(sx0, YF + 3, sx1, YF + 3 + fl); a.rect(sx0, YB - 3 - fl, sx1, YB - 3);
  a.rect(sx0 + fo, YF, sx1 - fo, YB, 'EQUIP-DETAIL');
  for (let i = 0; i < n && !(fire && !smoke); i++) a.line(ix0, ym, ix1, ym, 'EQUIP-HIDDEN');
  a.line(sx0 + fo, ym, sx1 + (rs ? rs * 0.5 : 0), ym, 'EQUIP-HIDDEN');
  if (fire && !smoke) { a.line(ix0, ym - D * 0.3, ix1, ym - D * 0.3, 'EQUIP-HIDDEN'); a.line(ix0, ym + D * 0.3, ix1, ym + D * 0.3, 'EQUIP-HIDDEN'); }
  a.log('Added the sleeve, two bolted flanges, ' + (fire && !smoke ? 'the stowed curtain blades, retaining angles and fusible link' : (smoke || motor ? 'airfoil/multi-blade assembly, crank linkage and the actuator' : 'opposed blades, crank linkage and the quadrant hand lever')) + ' (plan and 3D).');
}

function silencer(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const nose = D * 0.09, y0 = YF + nose, y1 = YB - nose, fo = clamp(W * 0.04, 12, 28), ts = 4, fl = 12;
  a.box(X0 + fo, y0, Z1 - fo - ts, X1 - fo, y1, Z1 - fo); a.box(X0 + fo, y0, Z0 + fo, X1 - fo, y1, Z0 + fo + ts);
  a.box(X0 + fo, y0, Z0 + fo, X0 + fo + ts, y1, Z1 - fo); a.box(X1 - fo - ts, y0, Z0 + fo, X1 - fo, y1, Z1 - fo);
  const nb = clamp(Math.round(W / 190), 2, 4), pw = (W - 2 * fo) / (nb + 1), tb = pw * 0.52, zA = Z0 + fo + ts, zB = Z1 - fo - ts;
  for (let i = 1; i <= nb; i++) {
    const x = X0 + fo + pw * i, e = 14;
    a.box(x - tb / 2, y0 + 2, zA, x + tb / 2, y1 - 2, zB);
    for (const [yb, ys] of [[y0 + 2, -1], [y1 - 2, 1]]) {
      const poly = []; for (let k = 0; k <= 10; k++) { const t = PI * k / 10; poly.push([x - Math.cos(t) * tb / 2, yb + ys * Math.sin(t) * (nose - 2)]); }
      a.prism(poly, zA, zB);
    }
    for (let k = 0; k < 3; k++) a.line(x - tb / 2, y0, x - tb / 2, y1, 'EQUIP-HIDDEN');
    a.line(x + tb / 2, y0, x + tb / 2, y1, 'EQUIP-HIDDEN');
  }
  for (const [ya, yb, bo0, bo1] of [[y0, y0 + fl, y0 - 3, y0], [y1 - fl, y1, y1, y1 + 3]]) {
    a.frame(X0, Z0, X1, Z1, ya, yb, fo + 8);
    boltRow(a, bo0, bo1, X0 + (fo + 8) / 2, X1 - (fo + 8) / 2, Z0 + (fo + 8) / 2, Z1 - (fo + 8) / 2, 70, 3.5);
  }
  for (let i = 1; i < 5; i++) { const y = y0 + (y1 - y0) * i / 5; a.box(X0 + fo - 2, y - 7, Z1 - fo - ts - 3, X1 - fo + 2, y + 7, Z1 - fo); a.box(X0 + fo - 2, y - 7, Z0 + fo + ts, X1 - fo + 2, y + 7, Z0 + fo + ts + 3); }  // casing stiffeners
  a.box(X0 + fo - 4, a.cy - 90, Z0 + H * 0.3, X0 + fo, a.cy + 90, Z0 + H * 0.7);              // inspection plate
  for (const dy of [-80, 80]) for (const dz of [0.33, 0.67]) a.xcyl(X0 + fo - 8, X0 + fo - 4, a.cy + dy, Z0 + H * dz, 5, 8);
  a.outline('EQUIP-DETAIL'); a.rect(X0 + fo, y0, X1 - fo, y1);
  a.rect(X0, y0, X1, y0 + fl); a.rect(X0, y1 - fl, X1, y1);
  a.line(a.cx, YF + 60, a.cx, YF + 160, 'EQUIP-DETAIL'); a.line(a.cx - 30, YF + 130, a.cx, YF + 160, 'EQUIP-DETAIL'); a.line(a.cx + 30, YF + 130, a.cx, YF + 160, 'EQUIP-DETAIL');
  a.log('Added the casing with stiffeners, two bolted end flanges, ' + nb + ' bullet-nosed splitter baffles and an inspection plate (plan and 3D).');
}

/* ------------------------------------------------------------------ access doors, sensors, thermostats */

function accessDoor(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T, m = mn(U, V);
  const fb = m * 0.1, wf = T * 0.5, wd = T * 0.62;
  a.outline();
  l.ring(0, 0, U, V, wf, wf + clamp(T * 0.16, 2, 12), fb);                                   // mounting frame
  l.box(fb * 0.7, fb * 0.7, 0, U - fb * 0.7, V - fb * 0.7, wf);                              // duct collar behind
  l.box(fb * 1.0, fb * 1.0, wd, U - fb * 1.0, V - fb * 1.0, T * 0.9);                        // door panel
  l.ring(fb * 1.0, fb * 1.0, U - fb * 1.0, V - fb * 1.0, wf + 1, wd, 2.5);                  // gasket
  const bead = clamp(m * 0.01, 1.5, 4);
  l.box(fb * 2.2, fb * 2.2, T * 0.9, U - fb * 2.2, fb * 2.2 + bead * 2, T); l.box(fb * 2.2, V - fb * 2.2 - bead * 2, T * 0.9, U - fb * 2.2, V - fb * 2.2, T);
  l.box(fb * 2.2, fb * 2.2, T * 0.9, fb * 2.2 + bead * 2, V - fb * 2.2, T); l.box(U - fb * 2.2 - bead * 2, fb * 2.2, T * 0.9, U - fb * 2.2, V - fb * 2.2, T);
  l.ext(fb * 2.2, U - fb * 2.2, [[V / 2 - bead, T * 0.9], [V / 2 + bead, T * 0.9], [V / 2 + bead, T * 0.97], [V / 2 - bead, T * 0.97]]);
  const hv = [V * 0.2, V * 0.8], hr = clamp(m * 0.025, 2, 6);
  for (const v of hv) { l.cylV = null; l.tube([[fb * 0.55, v - V * 0.07, wf + 3], [fb * 0.55, v + V * 0.07, wf + 3]], [hr, hr], 10); l.box(fb * 0.55, v - V * 0.07, wf, fb * 1.0, v + V * 0.07, wf + 2 * hr); }   // hinges
  for (const v of [V * 0.3, V * 0.7]) {                                                      // quarter-turn latches
    const u = U - fb * 0.55; l.cyl(u, v, wf + 1, T * 0.9, hr * 1.7, 14); l.box(u - hr * 2.4, v - hr * 0.5, T * 0.9, u + hr * 2.4, v + hr * 0.5, T * 0.97);
  }
  l.box(U * 0.7, V / 2 - V * 0.07, T * 0.9, U * 0.78, V / 2 + V * 0.07, T); l.box(U * 0.7, V / 2 - V * 0.07, T * 0.97, U * 0.82, V / 2 + V * 0.07, T);   // pull
  for (let i = 0; i < 4; i++) for (const [u, v] of [[fb / 2, V * (i + 0.5) / 4], [U - fb / 2, V * (i + 0.5) / 4]]) l.cyl(u, v, wf + clamp(T * 0.16, 2, 12), wf + clamp(T * 0.16, 2, 12) + 1.4, hr * 0.8, 8);
  if (l.flat) {
    a.rect(a.X0 + fb, a.YF + fb, a.X1 - fb, a.YB - fb, 'EQUIP-DETAIL'); a.rect(a.X0 + fb * 2, a.YF + fb * 2, a.X1 - fb * 2, a.YB - fb * 2, 'EQUIP-DETAIL');
    for (const v of hv) a.rect(a.X0 + fb * 0.4, a.YF + v - V * 0.07, a.X0 + fb, a.YF + v + V * 0.07, 'EQUIP-DETAIL');
    for (const v of [V * 0.3, V * 0.7]) a.circ(a.X1 - fb * 0.55, a.YF + v, hr * 1.7, 'EQUIP-DETAIL');
  } else {
    a.line(a.X0 + fb, a.YF, a.X0 + fb, a.YB, 'EQUIP-DETAIL'); a.line(a.X1 - fb, a.YF, a.X1 - fb, a.YB, 'EQUIP-DETAIL');
    a.rect(a.X0 + fb * 0.7, a.YB - wf, a.X1 - fb * 0.7, a.YB, 'EQUIP-HIDDEN');
  }
  a.log('Added the mounting frame, duct collar, gasketed door panel with stiffening bead, two hinges, two quarter-turn latches and a pull (plan and 3D).');
}

function thermostat(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T;
  l.box(U * 0.03, V * 0.02, 0, U * 0.97, V * 0.98, T * 0.28);                                  // back plate
  l.box(U * 0.06, V * 0.05, T * 0.28, U * 0.94, V * 0.95, T * 0.74);                           // body
  l.box(U * 0.1, V * 0.08, T * 0.74, U * 0.9, V * 0.92, T * 0.9);                              // cover
  const bz = U * 0.026;
  l.ring(U * 0.18, V * 0.5, U * 0.82, V * 0.88, T * 0.9, T, bz); l.box(U * 0.18 + bz, V * 0.5 + bz, T * 0.9, U * 0.82 - bz, V * 0.88 - bz, T * 0.94);
  for (let d = 0; d < 3; d++) {                                                                 // a three-digit seven-segment read-out
    const u0 = U * (0.28 + d * 0.14), w = U * 0.09, h = V * 0.2, v0 = V * 0.54, t = V * 0.016;
    l.box(u0, v0 + h * 2, T * 0.94, u0 + w, v0 + h * 2 + t, T * 0.97);
    l.box(u0, v0 + h, T * 0.94, u0 + w, v0 + h + t, T * 0.97); l.box(u0, v0, T * 0.94, u0 + w, v0 + t, T * 0.97);
    l.box(u0, v0, T * 0.94, u0 + t, v0 + h * 2 + t, T * 0.97); l.box(u0 + w - t, v0 + h * 0.2, T * 0.94, u0 + w, v0 + h * 2 + t, T * 0.97);
  }
  for (let i = 0; i < 4; i++) { const u = U * (0.22 + i * 0.185); l.cyl(u, V * 0.32, T * 0.9, T, U * 0.055, 16); l.cyl(u, V * 0.32, T * 0.9, T * 0.96, U * 0.07, 16); }
  for (let i = 0; i < 9; i++) l.box(U * 0.2, V * 0.1 + i * V * 0.016, T * 0.9, U * 0.8, V * 0.1 + i * V * 0.016 + V * 0.008, T * 0.95);   // vent ribs
  for (let i = 0; i < 7; i++) { l.box(U * 0.11, V * 0.46 + i * V * 0.0 + 0, T * 0.9, U * 0.11 + U * 0.01, V * 0.5, T * 0.92); }
  l.cyl(U * 0.86, V * 0.2, T * 0.9, T * 0.98, U * 0.03, 12);
  for (const [u, v] of [[U * 0.1, V * 0.04], [U * 0.9, V * 0.04], [U * 0.1, V * 0.96], [U * 0.9, V * 0.96]]) l.cyl(u, v, T * 0.2, T * 0.3, U * 0.025, 8);
  l.ell(U * 0.5, V * 0.93, T * 0.9, U * 0.03, V * 0.012, T * 0.05, 8, 5);
  a.outline(); a.rect(a.X0 + U * 0.06, a.YF + (l.flat ? V * 0.05 : 0), a.X1 - U * 0.06, a.YB - (l.flat ? V * 0.05 : 0), 'EQUIP-DETAIL');
  if (l.flat) a.circ(a.cx, a.cy, U * 0.08, 'EQUIP-DETAIL'); else a.line(a.cx - U * 0.15, a.YF + 1, a.cx + U * 0.15, a.YF + 1, 'EQUIP-DETAIL');
  a.log('Added the back plate, body, cover with a display bezel and three seven-segment digits, four buttons, vent ribs and corner screws (plan and 3D).');
}

function co2Sensor(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T;
  l.box(0, 0, 0, U, V, T * 0.3);
  l.box(U * 0.04, V * 0.04, T * 0.3, U * 0.96, V * 0.96, T * 0.85);
  l.ring(U * 0.08, V * 0.08, U * 0.92, V * 0.92, T * 0.85, T, U * 0.03);
  for (let i = 0; i < 12; i++) l.box(U * 0.14, V * (0.16 + i * 0.037), T * 0.85, U * 0.6, V * (0.16 + i * 0.037) + V * 0.018, T * 0.97);   // intake louvres
  l.box(U * 0.66, V * 0.16, T * 0.85, U * 0.88, V * 0.5, T * 0.92);                             // label plate
  for (let k = 0; k < 4; k++) l.box(U * 0.7, V * (0.2 + k * 0.07), T * 0.92, U * 0.84, V * (0.2 + k * 0.07) + V * 0.02, T * 0.95);
  l.cyl(U * 0.76, V * 0.72, T * 0.85, T * 0.98, U * 0.045, 16); l.ell(U * 0.76, V * 0.72, T * 0.98, U * 0.04, U * 0.04, T * 0.04, 10, 6);   // status lens
  l.cyl(U * 0.76, V * 0.84, T * 0.85, T * 0.95, U * 0.025, 10);
  for (const [u, v] of [[U * 0.05, V * 0.05], [U * 0.95, V * 0.05], [U * 0.05, V * 0.95], [U * 0.95, V * 0.95]]) l.cyl(u, v, T * 0.3, T * 0.9, U * 0.025, 8);
  a.outline(); a.rect(a.X0 + U * 0.08, a.YF + (l.flat ? V * 0.08 : 0), a.X1 - U * 0.08, a.YB - (l.flat ? V * 0.08 : 0), 'EQUIP-DETAIL');
  if (l.flat) { a.circ(a.X0 + U * 0.76, a.YF + V * 0.72, U * 0.045, 'EQUIP-DETAIL'); for (let i = 0; i < 6; i++) a.line(a.X0 + U * 0.14, a.YF + V * (0.16 + i * 0.074), a.X0 + U * 0.6, a.YF + V * (0.16 + i * 0.074), 'EQUIP-DETAIL'); }
  a.log('Added the back plate, housing, face frame, intake louvres, label plate, status lens and corner screws (plan and 3D).');
}

function tempPuck(a, name) {
  const l = new L(a, modeFor(a)), U = l.U, V = l.V, T = l.T, R = mn(U, V) / 2, cu = U / 2, cv = V / 2;
  l.cyl(cu, cv, 0, T * 0.25, R, 32); l.cyl(cu, cv, T * 0.25, T * 0.55, R * 0.88, 32);
  l.cone(cu, cv, T * 0.55, T * 0.8, R * 0.88, R * 0.7, 32);
  l.ell(cu, cv, T * 0.8, R * 0.7, R * 0.7, T * 0.2, 24, 8);
  l.cyl(cu, cv, T * 0.55, T * 0.97, R * 0.2, 18); l.cone(cu, cv, T * 0.97, T, R * 0.22, R * 0.18, 18);   // sensing head
  for (let k = 0; k < 14; k++) { const ang = k * 2 * PI / 14; l.tube([[cu + Math.cos(ang) * R * 0.4, cv + Math.sin(ang) * R * 0.4, T * 0.78], [cu + Math.cos(ang) * R * 0.66, cv + Math.sin(ang) * R * 0.66, T * 0.72]], [1.5, 1.5], 6); }
  l.cone(cu, cv, T * 0.25, T * 0.27, R * 1.0, R * 0.7, 32);
  for (let k = 0; k < 3; k++) { const ang = k * 2 * PI / 3 + 0.5; l.cyl(cu + Math.cos(ang) * R * 0.78, cv + Math.sin(ang) * R * 0.78, T * 0.55, T * 0.6, R * 0.05, 8); }
  a.circ(a.cx, a.cy, R); a.circ(a.cx, a.cy, R * 0.88, 'EQUIP-DETAIL'); a.circ(a.cx, a.cy, R * 0.2, 'EQUIP-DETAIL'); a.circ(a.cx, a.cy, R * 0.55, 'EQUIP-DETAIL');
  a.log('Added the wall base, the housing, the domed cover with a ring of vent slots and the sensing head (plan and 3D).');
}

function ductTemp(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const plate = 3, bz0 = Z1 - H * 0.26, bx = W * 0.4;
  a.box(X0, YF, bz0 - plate, X1, YB, bz0);                                                     // flange plate
  a.box(cx - bx, cy - bx, bz0, cx + bx, cy + bx, Z1 - 6);                                      // enclosure
  a.box(cx - bx - 1, cy - bx - 1, Z1 - 12, cx + bx + 1, cy + bx + 1, Z1 - 5);                  // lid lip
  a.box(cx - bx + 3, cy - bx + 3, Z1 - 6, cx + bx - 3, cy + bx - 3, Z1);                       // lid
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(cx + sx * (bx - 5), cy + sy * (bx - 5), Z1 - 6, Z1, 2.6, 8); a.cyl(X0 + (sx > 0 ? W - 7 : 7), YF + (sy > 0 ? D - 7 : 7), bz0 - plate, bz0 + 2, 2.4, 8); }
  a.ycyl(cy + bx, mn(YB, cy + bx + 6), cx, bz0 + (Z1 - 6 - bz0) * 0.5, 9, 12);                    // conduit hub
  a.cyl(cx, cy, bz0 - 38, bz0 - plate, 7.5, 14); a.cyl(cx, cy, bz0 - 44, bz0 - 38, 8.5, 6);        // probe gland
  a.cyl(cx, cy, Z0 + 6, bz0 - 38, 4.2, 12); a.ell(cx, cy, Z0 + 6, 4.2, 4.2, 5, 10, 5);             // probe rod and tip
  for (let k = 0; k < 6; k++) a.ell(cx, cy, Z0 + 14 + k * 8, 4.6, 4.6, 1.4, 10, 3);
  for (let i = 0; i < 4; i++) a.box(cx - bx + 6, cy - bx - 0.01, bz0 + 6 + i * 9, cx + bx - 6, cy - bx + 0.01 + 0.02, bz0 + 8 + i * 9);
  a.box(cx - bx + 8, cy - bx - 0.1, bz0 + (Z1 - bz0) * 0.4, cx + bx - 8, cy - bx, bz0 + (Z1 - bz0) * 0.4 + 14);   // label
  a.rect(X0, YF, X1, YB); a.rect(cx - bx, cy - bx, cx + bx, cy + bx, 'EQUIP-DETAIL'); a.circ(cx, cy, 4.2, 'EQUIP-DETAIL'); a.circ(cx, cy, 7.5, 'EQUIP-DETAIL');
  a.circ(cx, cy + bx + 3, 9, 'EQUIP-DETAIL');
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.circ(X0 + (sx > 0 ? W - 7 : 7), YF + (sy > 0 ? D - 7 : 7), 2.4, 'EQUIP-DETAIL');
  a.log('Added the flange plate, the enclosure with lid and screws, the conduit hub, the probe gland, the probe rod with a rounded tip and ribs (plan and 3D).');
}

/* ------------------------------------------------------------------ valves */

function pipeEnds(a, rp, zc, x0, x1, flangeR, tf, bolts) {
  const { X0, X1, cy } = a;
  for (const [fx0, fx1, sx] of [[X0, X0 + tf, 1], [X1 - tf, X1, -1]]) {
    a.xcyl(fx0, fx1, cy, zc, flangeR, 28);
    for (let k = 0; k < bolts; k++) { const t = k * 2 * PI / bolts + PI / bolts; const y = cy + Math.cos(t) * flangeR * 0.78, z = zc + Math.sin(t) * flangeR * 0.78; a.xcyl(sx > 0 ? fx0 : fx0 - 4, sx > 0 ? fx1 + 4 : fx1, y, z, flangeR * 0.07, 6); }
    a.rect(sx > 0 ? X0 : X1 - tf, cy - flangeR, sx > 0 ? X0 + tf : X1, cy + flangeR, 'EQUIP');
  }
}
function pipePlan(a, rp, bodyR) {
  const { X0, X1, cy, cx } = a;
  a.line(X0, cy - rp, X1, cy - rp, 'EQUIP-DETAIL'); a.line(X0, cy + rp, X1, cy + rp, 'EQUIP-DETAIL');
  a.poly([[cx - bodyR * 1.5, cy + bodyR * 0.7], [cx, cy], [cx - bodyR * 1.5, cy - bodyR * 0.7]], 'EQUIP-DETAIL'); a.poly([[cx + bodyR * 1.5, cy + bodyR * 0.7], [cx, cy], [cx + bodyR * 1.5, cy - bodyR * 0.7]], 'EQUIP-DETAIL');
}

function ballValve(a, name) {
  const { X0, X1, Z0, Z1, W, D, H, cx, cy } = a;
  const R = mn(D * 0.4, H * 0.34), zc = Z0 + R, rp = R * 0.6;
  a.xcyl(X0, X1, cy, zc, rp, 16);
  for (const sx of [-1, 1]) {
    const hx0 = sx < 0 ? X0 : X1 - W * 0.17, hx1 = sx < 0 ? X0 + W * 0.17 : X1;
    a.xcyl(hx0, hx1, cy, zc, rp * 1.15, 6);                                                     // hex end
    a.xcyl(hx0 + sx * 0 + (sx < 0 ? W * 0.17 : -W * 0.04), hx1 + (sx < 0 ? W * 0.04 : -W * 0.17), cy, zc, rp * 1.08, 14);
    a.xcyl(cx + sx * W * 0.2 - W * 0.05, cx + sx * W * 0.2 + W * 0.05, cy, zc, R * 0.88, 6);   // tail nut
  }
  a.ell(cx, cy, zc, W * 0.24, R, R, 26, 14); a.xcyl(cx - W * 0.02, cx + W * 0.02, cy, zc, R * 1.0, 24);
  a.cyl(cx, cy, zc + R * 0.7, zc + R * 1.3, R * 0.22, 14); a.cyl(cx, cy, zc + R * 1.05, zc + R * 1.35, R * 0.34, 6);   // stem and gland nut
  const hz = Z1 - H * 0.1;
  a.cyl(cx, cy, zc + R * 1.35, hz - 2, R * 0.16, 10);
  a.box(cx - R * 0.4, cy - R * 0.2, hz - H * 0.05, cx + W * 0.36, cy + R * 0.2, hz);          // handle bar
  a.box(cx - R * 0.5, cy - R * 0.45, hz - H * 0.05, cx + R * 0.45, cy + R * 0.45, hz - H * 0.02);   // stop plate
  a.xcyl(cx + W * 0.2, cx + W * 0.36, cy, hz - H * 0.025, H * 0.045, 12);                      // grip
  a.cyl(cx, cy, hz, Z1, R * 0.2, 6);
  a.ell(cx + W * 0.36, cy, hz - H * 0.025, H * 0.03, H * 0.03, H * 0.03, 8, 5);
  a.line(X0, cy - rp, X1, cy - rp, 'EQUIP-DETAIL'); a.line(X0, cy + rp, X1, cy + rp, 'EQUIP-DETAIL');
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.34, 'EQUIP-DETAIL');
  a.rect(X0, cy - rp * 1.3, X0 + W * 0.17, cy + rp * 1.3); a.rect(X1 - W * 0.17, cy - rp * 1.3, X1, cy + rp * 1.3);
  a.rect(cx - R * 0.4, cy - R * 0.2, cx + W * 0.36, cy + R * 0.2, 'EQUIP-DETAIL'); a.line(cx - R * 0.4, cy, cx + W * 0.36, cy, 'EQUIP-DETAIL');
  a.log('Added the hex end connections, nipples, the spherical body with tail nuts, the stem and gland and the lever handle with grip (plan and 3D).');
}

function butterflyValve(a, name) {
  const { X0, X1, Z0, Z1, W, D, H, cx, cy } = a;
  const R = mn(D * 0.5, H * 0.34), zc = Z0 + R, tf = W * 0.09, rp = R * 0.64;
  a.xcyl(X0, X1, cy, zc, rp, 24);                                                              // pipe stubs
  pipeEnds(a, rp, zc, X0, X1, R * 0.98, tf, 8);
  a.xcyl(cx - W * 0.16, cx + W * 0.16, cy, zc, R * 0.88, 32);                                  // wafer body
  for (const sx of [-1, 1]) { a.xcyl(cx + sx * W * 0.16 - 3, cx + sx * W * 0.16 + 3, cy, zc, R * 0.94, 32); }
  for (let k = 0; k < 4; k++) { const t = k * PI / 2 + PI / 4; a.xcyl(X0 + tf * 0.5, X1 - tf * 0.5, cy + Math.cos(t) * R * 0.78, zc + Math.sin(t) * R * 0.78, R * 0.045, 8); }
  a.cyl(cx, cy, zc + R * 0.6, zc + R * 1.25, R * 0.24, 16); a.cyl(cx, cy, zc + R * 1.2, zc + R * 1.3, R * 0.36, 18);   // neck and top flange
  const nz = zc + R * 1.3;
  a.box(cx - R * 0.4, cy - R * 0.1, nz, cx + W * 0.28, cy + R * 0.1, nz + (Z1 - nz) * 0.4);    // notch plate
  for (let k = 0; k < 7; k++) a.box(cx + R * 0.45 + k * W * 0.03, cy - R * 0.1, nz + (Z1 - nz) * 0.4, cx + R * 0.45 + k * W * 0.03 + 2.5, cy + R * 0.1, nz + (Z1 - nz) * 0.55);
  a.cyl(cx, cy, nz, Z1 - 4, R * 0.1, 8);
  a.box(cx - R * 0.3, cy - R * 0.14, Z1 - (Z1 - nz) * 0.35, cx + W * 0.4, cy + R * 0.14, Z1 - (Z1 - nz) * 0.18);   // lever
  a.xcyl(cx + W * 0.26, cx + W * 0.4, cy, Z1 - (Z1 - nz) * 0.265, (Z1 - nz) * 0.1, 12);
  a.cyl(cx, cy, Z1 - (Z1 - nz) * 0.35, Z1, R * 0.16, 6);
  pipePlan(a, rp, R * 0.5);
  a.circ(cx, cy, R * 0.24, 'EQUIP-DETAIL'); a.rect(cx - W * 0.16, cy - R * 0.88, cx + W * 0.16, cy + R * 0.88, 'EQUIP-DETAIL'); a.rect(cx - R * 0.3, cy - R * 0.14, cx + W * 0.4, cy + R * 0.14, 'EQUIP-DETAIL');
  a.log('Added the pipe stubs with flanges and bolts, the wafer body, neck, notch plate and lever handle (plan and 3D).');
}

function controlValve(a, name) {
  const { X0, X1, Z0, Z1, W, D, H, cx, cy } = a;
  const R = mn(D * 0.3, H * 0.22), zc = Z0 + R * 1.15, rp = R * 0.7, tf = W * 0.07;
  a.xcyl(X0, X1, cy, zc, rp, 20);
  pipeEnds(a, rp, zc, X0, X1, mn(D * 0.5, rp * 1.75), tf, 4);
  a.xcyl(cx - W * 0.22, cx + W * 0.22, cy, zc, R * 1.0, 28); a.ell(cx, cy, zc, W * 0.21, R * 1.05, R * 1.05, 22, 12);   // globe body
  const zb = zc + R * 1.25;
  a.cyl(cx, cy, zc, zb, R * 0.62, 20); a.cyl(cx, cy, zb - R * 0.3, zb, R * 0.86, 6);           // bonnet and nut
  const zy = Z0 + H * 0.64, ra = mn(D * 0.42, W * 0.22);
  for (const sx of [-1, 1]) a.cyl(cx + sx * R * 0.5, cy, zb, zy, R * 0.12, 8);                  // yoke posts
  a.cyl(cx, cy, zb, zy, R * 0.07, 6);
  a.box(cx - ra, cy - ra * 0.3, zy - 4, cx + ra, cy + ra * 0.3, zy);
  a.cyl(cx, cy, zy, Z1 - ra * 0.5, ra, 28); a.ell(cx, cy, Z1 - ra * 0.5, ra, ra, ra * 0.5, 24, 8);   // actuator and dome
  a.cyl(cx, cy, zy + (Z1 - ra * 0.5 - zy) * 0.5, zy + (Z1 - ra * 0.5 - zy) * 0.52, ra * 1.04, 28);
  a.box(cx - ra * 0.35, cy + ra * 0.55, zy + 6, cx + ra * 0.35, mn(a.YB, cy + ra * 1.0), zy + (Z1 - zy) * 0.45);   // wiring box
  a.ycyl(cy + ra * 0.6, cy + ra * 0.6 + 2, cx - ra * 0.5, zy + (Z1 - zy) * 0.28, 4, 8);
  a.box(cx + ra - 1, cy - 5, zy + 14, cx + ra + 4 > a.X1 ? a.X1 : cx + ra + 4, cy + 5, zy + 14 + (Z1 - zy) * 0.45);   // position indicator
  a.line(a.X0, cy - rp, a.X1, cy - rp, 'EQUIP-DETAIL'); a.line(a.X0, cy + rp, a.X1, cy + rp, 'EQUIP-DETAIL');
  a.circ(cx, cy, ra); a.circ(cx, cy, R * 0.62, 'EQUIP-DETAIL'); a.rect(cx - W * 0.22, cy - R, cx + W * 0.22, cy + R, 'EQUIP-DETAIL');
  a.rect(cx - ra * 0.35, cy + ra * 0.55, cx + ra * 0.35, mn(a.YB, cy + ra), 'EQUIP-DETAIL');
  a.poly([[cx - R * 1.4, cy + R * 0.5], [cx, cy], [cx - R * 1.4, cy - R * 0.5]], 'EQUIP-DETAIL'); a.poly([[cx + R * 1.4, cy + R * 0.5], [cx, cy], [cx + R * 1.4, cy - R * 0.5]], 'EQUIP-DETAIL');
  a.log('Added the flanged pipe ends with bolts, the globe body, bonnet, yoke, the actuator drum with dome, wiring box and position indicator (plan and 3D).');
}

function balancingValve(a, name) {
  const { X0, X1, Z0, Z1, W, D, H, cx, cy } = a;
  const R = mn(D * 0.3, H * 0.26), zc = Z0 + R * 1.05, rp = R * 0.62;
  a.xcyl(X0, X1, cy, zc, rp, 14);
  for (const sx of [-1, 1]) { const x0 = sx < 0 ? X0 : X1 - W * 0.16, x1 = sx < 0 ? X0 + W * 0.16 : X1; a.xcyl(x0, x1, cy, zc, rp * 1.35, 6); }
  a.xcyl(cx - W * 0.2, cx + W * 0.2, cy, zc, R, 24); a.ell(cx, cy, zc, W * 0.19, R * 1.04, R * 1.04, 20, 10);
  const zb = zc + R * 1.0;
  a.cyl(cx, cy, zc, zb, R * 0.6, 18); a.cyl(cx, cy, zb - R * 0.25, zb, R * 0.78, 6);
  const zh = Z1 - H * 0.12, rh = mn(D * 0.42, W * 0.3);
  a.cyl(cx, cy, zb, zh - 2, R * 0.2, 12); a.cyl(cx, cy, zb + (zh - zb) * 0.3, zb + (zh - zb) * 0.6, R * 0.42, 16);   // spindle and memory stop
  a.cyl(cx, cy, zh - 4, zh + H * 0.08, R * 0.34, 14);                                           // hub
  const nseg = 16;
  for (let k = 0; k < nseg; k++) { const t0 = k * 2 * PI / nseg, t1 = (k + 1) * 2 * PI / nseg; a.tube([[cx + Math.cos(t0) * rh, cy + Math.sin(t0) * rh, zh + 1], [cx + Math.cos(t1) * rh, cy + Math.sin(t1) * rh, zh + 1]], [H * 0.035, H * 0.035], 8); a.ell(cx + Math.cos(t0) * rh, cy + Math.sin(t0) * rh, zh + 1, H * 0.035, H * 0.035, H * 0.035, 8, 5); }
  for (let k = 0; k < 4; k++) { const t = k * PI / 2; a.tube([[cx, cy, zh + 1], [cx + Math.cos(t) * rh, cy + Math.sin(t) * rh, zh + 1]], [H * 0.025, H * 0.025], 8); }
  for (const sx of [-1, 1]) { const x = cx + sx * W * 0.13; a.ycyl(cy + R * 0.9, cy + R * 1.4, x, zc + R * 0.35, R * 0.17, 8); a.ycyl(cy + R * 1.4, cy + R * 1.55, x, zc + R * 0.35, R * 0.23, 8); }   // test points
  a.box(cx + R * 0.7, cy - R * 0.2, zc + R * 0.2, cx + R * 1.1, cy + R * 0.2, zc + R * 0.7);    // flow tag
  a.line(X0, cy - rp, X1, cy - rp, 'EQUIP-DETAIL'); a.line(X0, cy + rp, X1, cy + rp, 'EQUIP-DETAIL');
  a.circ(cx, cy, rh); a.circ(cx, cy, R * 0.34, 'EQUIP-DETAIL'); a.rect(cx - W * 0.2, cy - R, cx + W * 0.2, cy + R, 'EQUIP-DETAIL');
  a.rect(X0, cy - rp * 1.35, X0 + W * 0.16, cy + rp * 1.35); a.rect(X1 - W * 0.16, cy - rp * 1.35, X1, cy + rp * 1.35);
  for (const sx of [-1, 1]) a.circ(cx + sx * W * 0.13, cy + R * 1.2, R * 0.2, 'EQUIP-DETAIL');
  a.poly([[cx - R * 1.4, cy + R * 0.5], [cx, cy], [cx - R * 1.4, cy - R * 0.5]], 'EQUIP-DETAIL'); a.poly([[cx + R * 1.4, cy + R * 0.5], [cx, cy], [cx + R * 1.4, cy - R * 0.5]], 'EQUIP-DETAIL');
  a.log('Added the threaded hex ends, the globe body, spindle with memory stop, the spoked handwheel, two test points and a flow tag (plan and 3D).');
}

export default [
  [/ball valve/i, ballValve],
  [/butterfly valve/i, butterflyValve],
  [/control valve/i, controlValve],
  [/balancing valve/i, balancingValve],
  [/duct silencer/i, silencer],
  [/(fire|smoke|motorized|volume) damper/i, damper],
  [/access door/i, accessDoor],
  [/duct temperature sensor/i, ductTemp],
  [/room temperature sensor/i, tempPuck],
  [/co2 sensor/i, co2Sensor],
  [/thermostat/i, thermostat],
  [/linear (slot )?diffuser/i, linearDiffuser],
  [/ceiling diffuser, 12 in round|ceiling exhaust register/i, roundDiffuser],
  [/(supply|ceiling) diffuser, (18|24) x (18|24)/i, squareDiffuser],
  [/grille|register/i, gridFace],
];
