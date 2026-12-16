/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-elec1.mjs - real 3D and plan for the electrical light fixtures that were published as plain boxes (R9 fix, slice elec1, 2026-12-16).
 * One builder per TYPE, sized from the body box (a.W / a.D / a.H) so every size in the name comes out right. Original geometry:
 * lathe (turned) parts, extrusions along X or Y, boxes, tubes and ellipsoids. Millimetres, z up, plan front at -Y, back at y = 0.
 */
import { Acc } from './com-core.mjs';

const TAU = Math.PI * 2, SQ2 = Math.SQRT2;
const sin = Math.sin, cos = Math.cos;

/** A turned part: revolve a profile [[r, z], ...] about the vertical axis at (cx, cy). seg 4 with ang0 = PI/4 gives a square pyramid. */
function lathe(a, cx, cy, prof, seg = 24, ang0 = 0) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, z0] = prof[i], [r1, z1] = prof[i + 1];
    if (r0 < 1e-6 && r1 < 1e-6) continue;
    for (let k = 0; k < seg; k++) {
      const t0 = ang0 + (k / seg) * TAU, t1 = ang0 + ((k + 1) / seg) * TAU;
      const P = (r, z, t) => [cx + r * cos(t), cy + r * sin(t), z];
      const A = P(r0, z0, t0), B = P(r0, z0, t1), C = P(r1, z1, t1), D = P(r1, z1, t0);
      if (r0 < 1e-6) a.t.push([A, C, D]); else if (r1 < 1e-6) a.t.push([A, B, D]); else a.t.push([A, B, C], [A, C, D]);
    }
  }
}
/** A closed ring (washer) between two radii and two heights. */
function ring(a, cx, cy, z0, z1, rIn, rOut, seg = 24) { lathe(a, cx, cy, [[rIn, z0], [rOut, z0], [rOut, z1], [rIn, z1], [rIn, z0]], seg); }
/** Extrude a convex (y,z) profile along X from x0 to x1. */
function xprism(a, pts, x0, x1) {
  let ar = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; ar += p[0] * q[1] - q[0] * p[1]; }
  if (ar < 0) pts = pts.slice().reverse();
  const n = pts.length, V = (x, p) => [x, p[0], p[1]];
  for (let i = 1; i < n - 1; i++) { a.t.push([V(x1, pts[0]), V(x1, pts[i]), V(x1, pts[i + 1])], [V(x0, pts[0]), V(x0, pts[i + 1]), V(x0, pts[i])]); }
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a.t.push([V(x0, p), V(x0, q), V(x1, q)], [V(x0, p), V(x1, q), V(x1, p)]); }
}
/** Extrude a convex (x,z) outline along Y from y0 to y1. */
function yprism(a, pts, y0, y1) {
  let ar = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; ar += p[0] * q[1] - q[0] * p[1]; }
  if (ar < 0) pts = pts.slice().reverse();
  const n = pts.length, V = (y, p) => [p[0], y, p[1]];
  for (let i = 1; i < n - 1; i++) { a.t.push([V(y0, pts[0]), V(y0, pts[i]), V(y0, pts[i + 1])], [V(y1, pts[0]), V(y1, pts[i + 1]), V(y1, pts[i])]); }
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a.t.push([V(y0, p), V(y1, q), V(y0, q)], [V(y0, p), V(y1, p), V(y1, q)]); }
}
/** A tapered, pitched blade (fan): radial s from r0 to r1, lateral l; z rises with tilt * l. */
function blade(a, cx, cy, ang, r0, r1, w0, w1, z, th, tilt) {
  const c = [[r0, -w0 / 2], [r1, -w1 / 2], [r1, w1 / 2], [r0, w0 / 2]], ca = cos(ang), sa = sin(ang);
  const v = [];
  for (const zz of [0, th]) for (const [s, l] of c) v.push([cx + s * ca - l * sa, cy + s * sa + l * ca, z + zz + tilt * l]);
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]];
  for (const t of f) a.t.push([v[t[0]], v[t[1]], v[t[2]]]);
}
/** A tube barrel along a direction from p0. */
function axis(a, p0, d, len, r0, r1, seg = 14) { a.tube([p0, [p0[0] + d[0] * len, p0[1] + d[1] * len, p0[2] + d[2] * len]], [r0, r1], seg); }
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
/** A bent tube from a list of points: short 2-point pieces and small round joints (no twist). */
function bent(a, pts, r, seg = 8) {
  for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], seg);
  for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], r, r, r, seg, Math.max(3, seg - 3));
}

/* ------------------------------------------------------------------ troffer */
function troffer(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  const fw = 24, fh = 14;
  // flange frame (the lay-in border)
  a.box(X0, YF, Z0, X1, YF + fw, Z0 + fh).box(X0, YB - fw, Z0, X1, YB, Z0 + fh);
  a.box(X0, YF + fw, Z0, X0 + fw, YB - fw, Z0 + fh).box(X1 - fw, YF + fw, Z0, X1, YB - fw, Z0 + fh);
  // lens panel set up into the frame, with prismatic ribs on its face
  a.box(X0 + fw, YF + fw, Z0 + 5, X1 - fw, YB - fw, Z0 + 9);
  for (let y = YF + fw + 8; y < YB - fw - 4; y += 19) a.box(X0 + fw + 3, y, Z0 + 2, X1 - fw - 3, y + 4, Z0 + 5);
  // the pan above the lens, its top plate and stiffeners
  a.box(X0 + fw, YF + fw, Z0 + fh, X1 - fw, YB - fw, Z1 - 30);
  a.box(X0 + 10, YF + 10, Z1 - 30, X1 - 10, YB - 10, Z1 - 27);
  for (let x = X0 + W / 6; x < X1 - 20; x += W / 3) a.box(x - 6, YF + 14, Z1 - 27, x + 6, YB - 14, Z1 - 12);
  // junction box with a conduit stub, hanger tabs
  const jx = X0 + W * 0.14;
  a.box(jx - 55, cy - 50, Z1 - 27, jx + 55, cy + 50, Z1 - 2);
  a.xcyl(jx + 55, jx + 100, cy, Z1 - 15, 11, 12); a.xcyl(jx + 100, jx + 108, cy, Z1 - 15, 15, 12);
  for (const x of [X0 + 40, X1 - 40]) for (const y of [YF + 40, YB - 40]) { a.box(x - 12, y - 1.5, Z1 - 27, x + 12, y + 1.5, Z1 - 4); a.cyl(x, y, Z1 - 4, Z1, 4, 8); }
  for (const x of [X0 + W * 0.33, X1 - W * 0.33]) a.box(x - 15, YF + 2, Z0 + fh, x + 15, YF + 10, Z0 + fh + 18);
  a.outline(); a.rect(X0 + fw, YF + fw, X1 - fw, YB - fw, 'EQUIP-DETAIL');
  a.line(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.line(X0, YB, X1, YF, 'EQUIP-DETAIL');
  a.log('Added the flange frame, prismatic lens with ribs, pan with stiffeners, junction box and conduit, and hanger tabs (plan and 3D).');
}

/* ------------------------------------------------------------------ cove light */
function cove(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const t = Math.max(2, Math.min(4, D * 0.04)), zl = Z0 + H * 0.42;
  a.box(X0 + 3, YB - t, Z0, X1 - 3, YB, Z1);                         // back wall
  a.box(X0 + 3, YF, Z0, X1 - 3, YB, Z0 + t);                         // bottom plate
  xprism(a, [[YF, Z0], [YF + t, Z0], [YF + t, zl], [YF + t * 0.4, zl + 4], [YF, zl]], X0 + 3, X1 - 3);   // front lip
  xprism(a, [[YF + D * 0.2, Z0 + t], [YB - D * 0.25, Z0 + t], [YB - D * 0.25, Z0 + t + 2], [YF + D * 0.2, Z0 + t + 2]], X0 + 3, X1 - 3);   // PCB
  const pitch = Math.max(20, W / 70);
  for (let x = X0 + 12; x < X1 - 10; x += pitch) a.box(x - 3, cy - 4, Z0 + t + 2, x + 3, cy + 4, Z0 + t + 4.5);   // LED chips
  for (const x of [X0, X1 - 3]) { a.box(x, YF, Z0, x + 3, YB, zl); a.box(x, YB - D * 0.3, Z0, x + 3, YB, Z1); }   // end caps
  const n = Math.max(2, Math.round(W / 600) + 1);
  for (let i = 0; i < n; i++) { const x = X0 + 40 + (W - 80) * i / (n - 1); a.box(x - 12, YB - t - 3, Z0 + t, x + 12, YB - t, Z1 - 8); a.ycyl(YB - t - 5, YB - t - 3, x, Z1 - 16, 5, 10); }
  a.box(X1 - 60, YB - t - 22, Z0 + t, X1 - 8, YB - t - 2, Z0 + t + 16);      // terminal block
  a.outline(); a.rect(X0, YF, X1, YF + t, 'EQUIP-DETAIL'); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL');
  for (let i = 0; i < n; i++) a.circ(X0 + 40 + (W - 80) * i / (n - 1), YB - t - 4, 5, 'EQUIP-DETAIL');
  a.log('Added the cove trough with back wall, front lip, end caps, LED board with chips, mounting clips and terminal block (plan and 3D).');
}

/* ------------------------------------------------------------------ linear strip / ceiling / pendant */
function linear(a, kind) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const bw = D, th = Math.max(1.5, bw * 0.035), hy0 = cy - bw / 2, hy1 = cy + bw / 2;
  const zt = kind === 'pendant' ? Z1 - H * 0.3 : Z1;
  const zb = Z0 + (zt - Z0) * 0.32;
  const xa = X0 + 3, xb = X1 - 3;
  a.box(xa, hy0, zt - th * 2, xb, hy1, zt - th);                       // top plate
  a.box(xa, hy0, zb, xb, hy0 + th, zt - th).box(xa, hy1 - th, zb, xb, hy1, zt - th);     // side walls
  for (let x = X0 + 40; x < X1 - 30; x += Math.max(60, W / 24)) a.box(x - 1.5, hy0 + th, zt - th, x + 1.5, hy1 - th, zt);   // stiffener ribs
  xprism(a, [[hy0 + th, zb], [hy1 - th, zb], [hy1 - th * 2.4, Z0 + (zb - Z0) * 0.4], [hy1 - bw * 0.2, Z0], [hy0 + bw * 0.2, Z0], [hy0 + th * 2.4, Z0 + (zb - Z0) * 0.4]], xa, xb);   // lens
  const pitch = Math.max(20, W / 80);
  const zp = zb + (zt - th * 2 - zb) * 0.2;
  a.box(xa + 4, cy - bw * 0.3, zp, xb - 4, cy + bw * 0.3, zp + 1.6);   // LED board
  for (let x = X0 + 14; x < X1 - 10; x += pitch) a.box(x - 2.5, cy - 2, zp + 1.6, x + 2.5, cy + 2, zp + 3.2);   // chips
  for (const [x0, x1] of [[X0, X0 + 3], [X1 - 3, X1]]) { a.box(x0, hy0, Z0 + 1, x1, hy1, zt); }   // end caps
  const rs = Math.min(5, bw * 0.12);
  const n = Math.max(2, Math.round(W / 500) + 1);
  for (let i = 0; i < n; i++) { const x = X0 + 25 + (W - 50) * i / (n - 1); a.cyl(x, cy, zt - th, zt, rs, 12); a.box(x - rs * 0.2, cy - rs * 0.9, zt - th * 0.6, x + rs * 0.2, cy + rs * 0.9, zt); }
  if (kind === 'pendant') for (const x of [X0 + W * 0.1, X1 - W * 0.1]) {
    a.cyl(x, cy, zt, Z1, 2.5, 8); a.cyl(x, cy, zt, zt + 8, Math.min(bw * 0.3, 9), 12); a.cyl(x, cy, Z1 - 7, Z1, Math.min(bw * 0.38, 14), 16);
  }
  a.rect(X0, hy0, X1, hy1); a.rect(X0 + 3, hy0 + bw * 0.2, X1 - 3, hy1 - bw * 0.2, 'EQUIP-DETAIL'); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL');
  for (let i = 0; i < n; i++) a.circ(X0 + 25 + (W - 50) * i / (n - 1), cy, rs, 'EQUIP-DETAIL');
  a.log(kind === 'pendant' ? 'Added the extruded housing, lens, LED board with chips, end caps, suspension cables and canopies (plan and 3D).'
    : 'Added the extruded housing, diffuser lens, LED board with chips, end caps, stiffener ribs and mounting screws (plan and 3D).');
}

/* ------------------------------------------------------------------ lighting track and heads */
/** One adjustable track head hanging from z = zTop, centered at x, over the space hh below it. */
function trackHead(a, x, cy, zTop, hh, face = -1) {
  const r = Math.min(hh * 0.2, 32);
  a.box(x - r * 0.55, cy - r * 0.45, zTop - hh * 0.14, x + r * 0.55, cy + r * 0.45, zTop);                    // adapter body
  a.cyl(x, cy, zTop - hh * 0.2, zTop - hh * 0.14, r * 0.45, 12);                                               // twist-lock collar
  const zy = zTop - hh * 0.2;
  for (const s of [-1, 1]) a.box(x + s * (r + 3) - 2, cy - 4, zy - hh * 0.3, x + s * (r + 3) + 2, cy + 4, zy);   // yoke arms
  a.box(x - r - 5, cy - 4, zy - 3, x + r + 5, cy + 4, zy);                                                    // yoke bridge
  const piv = [x, cy, zy - hh * 0.3];
  a.xcyl(x - r - 7, x + r + 7, cy, piv[2], Math.max(2.5, r * 0.12), 8);                                        // pivot screws
  const d = unit([0, face * 0.55, -0.83]), L = hh * 0.42;
  const p0 = [piv[0] - d[0] * L * 0.4, piv[1] - d[1] * L * 0.4, piv[2] - d[2] * L * 0.4];
  axis(a, p0, d, L * 1.4, r * 0.92, r, 16);                                                                    // barrel
  for (let k = 1; k <= 3; k++) { const q = [p0[0] + d[0] * L * 0.28 * k * 0.6, p0[1] + d[1] * L * 0.28 * k * 0.6, p0[2] + d[2] * L * 0.28 * k * 0.6]; axis(a, q, d, 2.4, r * 1.06, r * 1.06, 16); }   // cooling rings
  const q1 = [p0[0] + d[0] * L * 1.4, p0[1] + d[1] * L * 1.4, p0[2] + d[2] * L * 1.4];
  axis(a, q1, d, 3, r * 1.08, r * 1.08, 16);                                                                   // bezel
  axis(a, [q1[0] + d[0] * 2, q1[1] + d[1] * 2, q1[2] + d[2] * 2], d, 1, r * 0.82, r * 0.82, 16);              // lens
  axis(a, p0, d, -L * 0.1, r * 0.7, r * 0.7, 12);                                                              // rear cap
}
function track(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const heads = /48 in/i.test(name) && H > 80 ? 2 : 0;
  const tw = Math.min(D, 32), th = heads ? Math.min(H * 0.28, 28) : H;
  const zb = Z1 - th;
  const y0 = cy - tw / 2, y1 = cy + tw / 2, t = Math.max(1.5, tw * 0.06);
  const xa = X0 + 2, xb = X1 - 2;
  a.box(xa, y0, Z1 - t, xb, y1, Z1);                                                // channel back
  a.box(xa, y0, zb, xb, y0 + t, Z1 - t).box(xa, y1 - t, zb, xb, y1, Z1 - t);        // walls
  a.box(xa, y0 + t, zb, xb, y0 + tw * 0.32, zb + t).box(xa, y1 - tw * 0.32, zb, xb, y1 - t, zb + t);   // lips with the slot between
  for (const s of [-1, 1]) a.box(xa, cy + s * tw * 0.3 - 1.2, zb + t, xb, cy + s * tw * 0.3 + 1.2, zb + t + 2.5);   // conductors
  a.box(xa, cy - 2.5, zb + t, xb, cy + 2.5, zb + t + 1);                            // ground strip
  for (const [x0, x1, live] of [[X0, X0 + 2, 1], [X1 - 2, X1, 0]]) a.box(x0, y0, zb, x1, y1, Z1);   // end caps
  for (let x = X0 + 60; x < X1 - 40; x += 75) { a.cyl(x, y0 + t * 0.5 + (tw * 0.16), zb - 0.01, zb + t * 0.8, 1.6, 8); }   // joiner rivets on the lips
  const feedX = X0 + 2;
  a.box(feedX, y0 + 1, zb + t, feedX + Math.min(60, W * 0.08), y1 - 1, Z1 - t);     // live-end feed block
  const n = Math.max(2, Math.round(W / 600) + 1);
  for (let i = 0; i < n; i++) { const x = X0 + 30 + (W - 60) * i / (n - 1); a.box(x - 10, y0 - 0, Z1 - t - 4, x + 10, y1, Z1 - t); a.cyl(x, cy, Z1 - t - 2, Z1, 3.5, 10); }   // ceiling clips + screws
  if (heads) for (const f of [0.28, 0.72]) trackHead(a, X0 + W * f, cy, zb, H - th, -1);
  a.rect(X0, y0, X1, y1); a.line(X0, cy - tw * 0.3, X1, cy - tw * 0.3, 'EQUIP-DETAIL'); a.line(X0, cy + tw * 0.3, X1, cy + tw * 0.3, 'EQUIP-DETAIL');
  if (heads) for (const f of [0.28, 0.72]) { a.circ(X0 + W * f, cy - 25, 28, 'EQUIP-DETAIL'); a.line(X0 + W * f, cy, X0 + W * f, cy - 25, 'EQUIP-DETAIL'); }
  a.log(heads ? 'Added the track channel with conductors, live-end block, end caps, ceiling clips and two adjustable spot heads (plan and 3D).'
    : 'Added the track channel with slot lips, conductors, ground strip, live-end block, end caps and ceiling clips (plan and 3D).');
}
function trackHeadSingle(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const tw = Math.min(D * 0.3, 30), zb = Z1 - 24;
  a.box(cx - W * 0.5, cy - tw / 2, Z1 - 4, cx + W * 0.5, cy + tw / 2, Z1);          // stub of track, back
  a.box(cx - W * 0.5, cy - tw / 2, zb, cx + W * 0.5, cy - tw / 2 + 2, Z1 - 4).box(cx - W * 0.5, cy + tw / 2 - 2, zb, cx + W * 0.5, cy + tw / 2, Z1 - 4);
  a.box(cx - W * 0.5, cy - tw / 2, zb, cx + W * 0.5, cy - tw * 0.18, zb + 2).box(cx - W * 0.5, cy + tw * 0.18, zb, cx + W * 0.5, cy + tw / 2, zb + 2);
  trackHead(a, cx, cy, zb, H - 24, -1);
  a.circ(cx, cy, 26); a.rect(cx - W * 0.5, cy - tw / 2, cx + W * 0.5, cy + tw / 2, 'EQUIP-DETAIL'); a.circ(cx, cy - 22, 30, 'EQUIP-DETAIL');
  a.log('Added the track stub, twist-lock adapter, yoke, pivot screws and finned angled barrel with lens (plan and 3D).');
}

/* ------------------------------------------------------------------ recessed downlight */
function downlight(a) {
  const { Z0, Z1, W, H, cx, cy } = a;
  const R = W / 2, Ri = R * 0.78, fl = 4.5, Rc = R * 0.86;
  ring(a, cx, cy, Z0, Z0 + fl, Ri, R, 36);                                           // trim flange
  const hb = Math.min(H * 0.5, 60), zs = Z0 + fl, zl = zs + hb;
  const prof = [[Ri, zs]];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const r0 = Ri * (1 - 0.3 * i / n), r1 = Ri * (1 - 0.3 * (i + 1) / n), z0 = zs + hb * i / n, z1 = zs + hb * (i + 1) / n;
    prof.push([r0, z0 + (z1 - z0) * 0.15], [r0 * 0.93, z0 + (z1 - z0) * 0.55], [r1, z1]);
  }
  prof.push([0, zl]);
  lathe(a, cx, cy, prof, 32);                                                         // baffled reflector
  a.ell(cx, cy, zl - 2, Ri * 0.68, Ri * 0.68, 4, 20, 4);                              // lens
  lathe(a, cx, cy, [[Rc, zs], [Rc, Z1 - 8], [Rc * 0.9, Z1], [0, Z1]], 36);           // housing can
  ring(a, cx, cy, Z1 - 8, Z1 - 6, Rc * 0.94, Rc * 1.0, 36);
  a.box(cx - Rc * 0.9, cy - 6, Z1 - 12, cx + Rc * 0.9, cy + 6, Z1 - 8);              // mounting bar
  for (const s of [-1, 1]) { a.box(cx + s * Rc - (s > 0 ? 0 : 3), cy - 8, zs + 6, cx + s * Rc + (s > 0 ? 3 : 0), cy + 8, Z1 - 24); a.box(cx + s * (Rc * 0.55) - 3, cy + Rc * 0.5, Z1 - 14, cx + s * (Rc * 0.55) + 3, cy + Rc * 0.8, Z1 - 6); }
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + 0.78; a.cyl(cx + cos(t) * Ri * 0.93, cy + sin(t) * Ri * 0.93, Z0 + 0.2, Z0 + 0.4, 2.2, 6); }
  a.box(cx - Rc * 0.45, cy - Rc * 0.3, Z1 - 8, cx + Rc * 0.45, cy + Rc * 0.3, Z1);   // junction box
  a.circ(cx, cy, R); a.circ(cx, cy, Ri, 'EQUIP-DETAIL'); a.circ(cx, cy, Ri * 0.7, 'EQUIP-DETAIL');
  a.line(cx - Ri * 0.7, cy, cx + Ri * 0.7, cy, 'EQUIP-DETAIL'); a.line(cx, cy - Ri * 0.7, cx, cy + Ri * 0.7, 'EQUIP-DETAIL');
  a.log('Added the trim flange, baffled reflector, lens, housing can with mounting bar, spring clips and junction box (plan and 3D).');
}

/* ------------------------------------------------------------------ surface ceiling light */
function surfaceLight(a) {
  const { Z0, Z1, W, H, cx, cy } = a;
  const R = W / 2;
  lathe(a, cx, cy, [[0, Z1 - 6], [R * 0.98, Z1 - 6], [R * 0.98, Z1], [0, Z1]], 40);          // base plate
  const tz = Math.min(18, H * 0.25);
  ring(a, cx, cy, Z1 - 6 - tz, Z1 - 6, R * 0.9, R, 40);                                      // trim ring
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + 0.78; a.cyl(cx + cos(t) * R * 0.945, cy + sin(t) * R * 0.945, Z1 - 6 - tz - 3, Z1 - 6 - tz, 3, 8); }
  const zs = Z1 - 6 - tz + 1, zmin = Z0 + 9, prof = [];
  for (let i = 0; i <= 10; i++) { const g = i / 10 * Math.PI / 2; prof.push([R * 0.91 * cos(g), zs - (zs - zmin) * Math.pow(sin(g), 0.8)]); }
  lathe(a, cx, cy, prof, 40);                                                                  // frosted dome
  lathe(a, cx, cy, [[R * 0.12, zmin], [R * 0.14, zmin - 4], [R * 0.11, Z0], [0, Z0]], 20);    // finial cap
  a.cyl(cx, cy, zmin, zmin + 6, R * 0.04 + 2, 8);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.9, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.12, 'EQUIP-DETAIL');
  a.log('Added the base plate, trim ring with retaining screws, frosted dome and center finial (plan and 3D).');
}

/* ------------------------------------------------------------------ pendant light */
function pendant(a) {
  const { Z0, Z1, W, H, cx, cy } = a;
  const R = W / 2, hs = H * 0.58, cr = Math.min(60, R * 0.5);
  lathe(a, cx, cy, [[0, Z1 - 16], [cr, Z1 - 16], [cr * 0.97, Z1 - 4], [cr * 0.8, Z1], [0, Z1]], 28);   // canopy
  const zt = Z0 + hs;
  a.cyl(cx, cy, zt + 2, Z1 - 16, 3, 8);                                                        // cord
  const O = []; for (let i = 0; i <= 14; i++) { const t = i / 14; O.push([Math.max(R * 0.16, R * Math.pow(cos(t * Math.PI / 2 * 0.95), 0.8)), i === 14 ? zt : Z0 + hs * t]); }
  const I = O.map(([r, z], i) => [Math.max(0.5, r - 3), i === O.length - 1 ? z - 3 : z]).reverse();
  lathe(a, cx, cy, [...O, ...I, O[0]], 36);                                                   // shade, double wall, open below
  lathe(a, cx, cy, [[R * 0.16, zt], [R * 0.2, zt + 3], [R * 0.12, zt + 7], [0, zt + 7]], 20);  // neck cap
  a.cyl(cx, cy, Z0 + hs * 0.55, zt, 15, 12);                                                   // socket
  const br = Math.min(R * 0.3, 45);
  a.ell(cx, cy, Z0 + hs * 0.38, br, br, br * 1.2, 16, 10);                                     // bulb
  ring(a, cx, cy, Z0, Z0 + 2.5, R - 5, R, 36);                                                 // rolled rim
  a.circ(cx, cy, R); a.circ(cx, cy, R - 3, 'EQUIP-DETAIL'); a.circ(cx, cy, br, 'EQUIP-DETAIL'); a.circ(cx, cy, cr, 'EQUIP-HIDDEN');
  a.log('Added the canopy, cord, double-wall bell shade open below, socket and bulb (plan and 3D).');
}

/* ------------------------------------------------------------------ chandelier */
function chandelier(a, name) {
  const { Z0, Z1, W, H, cx, cy } = a;
  const n = /6 light/i.test(name) ? 6 : 8, R = W / 2, Ra = R - 40, sc = W / 762;
  lathe(a, cx, cy, [[0, Z1 - 22], [60 * sc + 10, Z1 - 22], [52 * sc + 8, Z1 - 6], [28, Z1], [0, Z1]], 24);   // ceiling canopy
  const zTop = Z1 - H * 0.26, Lc = zTop - Z0;
  for (let z = Z1 - 22, i = 0; z > zTop; z -= 18, i++) a.ell(cx, cy, z - 9, i % 2 ? 4 : 12, i % 2 ? 12 : 4, 12, 8, 5);   // chain
  const fr = [[0, 0], [14, 0], [11, .03], [34, .14], [16, .26], [12, .30], [44, .42], [18, .52], [14, .56], [50, .66], [20, .78], [24, .9], [8, 1], [0, 1]];
  lathe(a, cx, cy, fr.map(([r, f]) => [r * sc + (r ? 1 : 0), zTop - f * Lc]), 24);            // turned column
  const zc = zTop - 0.66 * Lc;
  lathe(a, cx, cy, [[0, zc - 8], [40 * sc, zc - 8], [48 * sc, zc], [40 * sc, zc + 8], [0, zc + 8]], 24);   // arm hub
  const ze = zc + H * 0.04;
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + 0.2, ux = cos(g), uy = sin(g), pts = [];
    for (let k = 0; k <= 7; k++) {
      const t = k / 7, rr = 36 * sc + (Ra - 36 * sc) * (1 - Math.pow(1 - t, 1.8));
      pts.push([cx + ux * rr, cy + uy * rr, zc - H * 0.07 * sin(Math.PI * t) + (ze - zc + H * 0.07 * 0) * Math.pow(t, 2.2)]);
    }
    bent(a, pts, 6.5 * sc + 1, 6);
    const ex = cx + ux * Ra, ey = cy + uy * Ra;
    lathe(a, ex, ey, [[0, ze - 3], [30 * sc + 4, ze], [34 * sc + 4, ze + 5], [13 * sc + 2, ze + 5], [0, ze + 5]], 16);   // drip pan
    const cr = 11 * sc + 2;
    a.cyl(ex, ey, ze + 4, ze + H * 0.1, cr, 14);                                               // candle sleeve
    ring(a, ex, ey, ze + H * 0.1, ze + H * 0.1 + 3, cr * 0.7, cr * 1.15, 14);
    a.ell(ex, ey, ze + H * 0.1 + H * 0.045, cr * 0.75, cr * 0.75, H * 0.05, 10, 6);            // flame-shaped lamp
    const mt = pts[4];
    for (let b = 0; b < 3; b++) a.ell(mt[0], mt[1], mt[2] - 14 - b * 15, 5 * sc + 2.5, 5 * sc + 2.5, 7 * sc + 3, 6, 4);   // hanging beads
    a.line(cx, cy, ex, ey, 'EQUIP-DETAIL'); a.circ(ex, ey, 30 * sc + 4);
  }
  a.circ(cx, cy, R, 'EQUIP-HIDDEN'); a.circ(cx, cy, 48 * sc, 'EQUIP');
  a.log(`Added the canopy, chain, turned column with hub, ${n} curved arms with drip pans, candle sleeves and lamps, and hanging beads (plan and 3D).`);
}

/* ------------------------------------------------------------------ ceiling fan */
function fan(a, name) {
  const { Z0, Z1, W, H, cx, cy } = a;
  const light = /with light/i.test(name), R = W / 2, nb = 4;
  lathe(a, cx, cy, [[0, Z1 - 40], [70, Z1 - 40], [66, Z1 - 12], [40, Z1], [0, Z1]], 28);        // canopy
  a.cyl(cx, cy, Z1 - 100, Z1 - 40, 12, 12);                                                     // downrod
  ring(a, cx, cy, Z1 - 105, Z1 - 96, 0, 22, 16);
  const zm0 = Z1 - 215;
  lathe(a, cx, cy, [[0, Z1 - 100], [48, Z1 - 100], [100, Z1 - 120], [120, Z1 - 150], [116, Z1 - 190], [84, zm0], [0, zm0]], 36);   // motor housing
  const zb = zm0 + 20;
  for (let i = 0; i < nb; i++) {
    const g = (i / nb) * TAU + 0.35, ux = cos(g), uy = sin(g), nx = -uy, ny = ux;
    blade(a, cx, cy, g, 330, R - 8, 150, 130, zb, 12, 0.05);                                   // blade
    for (const [s, hw] of [[150, 14], [240, 12]]) a.box(cx + ux * s - hw, cy + uy * s - hw, zb + 12, cx + ux * s + hw, cy + uy * s + hw, zb + 15);   // blade screw washers
    const p0 = [cx + ux * 100, cy + uy * 100, zb + 4], p1 = [cx + ux * 335, cy + uy * 335, zb + 14];
    a.tube([p0, p1], [8, 8], 6);                                                               // blade iron
    a.cyl(cx + ux * 110, cy + uy * 110, zb - 2, zb + 14, 10, 8);
    a.line(cx + ux * 100, cy + uy * 100, cx + ux * (R - 8), cy + uy * (R - 8), 'EQUIP-DETAIL');
    a.poly([[cx + ux * 330 - nx * 75, cy + uy * 330 - ny * 75], [cx + ux * (R - 8) - nx * 65, cy + uy * (R - 8) - ny * 65], [cx + ux * (R - 8) + nx * 65, cy + uy * (R - 8) + ny * 65], [cx + ux * 330 + nx * 75, cy + uy * 330 + ny * 75]], 'EQUIP');
  }
  if (light) {
    lathe(a, cx, cy, [[84, zm0], [90, zm0 - 8], [60, zm0 - 22], [56, zm0 - 40], [0, zm0 - 40]], 28);   // switch housing
    const zb2 = zm0 - 40;
    lathe(a, cx, cy, [[56, zb2], [96, zb2 - 8], [112, zb2 - 40], [108, zb2 - 70], [80, Z0 + 12], [30, Z0], [0, Z0]], 36);   // frosted bowl
    ring(a, cx, cy, zb2 - 8, zb2 - 3, 94, 102, 36);
    for (let k = 0; k < 3; k++) { const t = k * TAU / 3 + 0.5; a.cyl(cx + cos(t) * 70, cy + sin(t) * 70, zb2 - 3, zb2 + 1, 4, 8); }
    a.circ(cx, cy, 112, 'EQUIP-DETAIL');
  } else {
    lathe(a, cx, cy, [[84, zm0], [90, zm0 - 6], [60, zm0 - 18], [36, zm0 - 30], [0, zm0 - 38]], 28);       // motor cap
    a.ell(cx, cy, zm0 - 32, 20, 20, 8, 10, 4);
  }
  a.circ(cx, cy, R, 'EQUIP-HIDDEN'); a.circ(cx, cy, 120);
  a.log(light ? 'Added the canopy, downrod, motor housing, four pitched blades on irons, switch housing and frosted light bowl (plan and 3D).'
    : 'Added the canopy, downrod, motor housing, four pitched blades on irons and the motor cap (plan and 3D).');
}

/* ------------------------------------------------------------------ exhaust fan light */
function exhaust(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const fw = 14, g = Z0 + 7;
  a.box(X0, YF, Z0, X1, YF + fw, g).box(X0, YB - fw, Z0, X1, YB, g).box(X0, YF + fw, Z0, X0 + fw, YB - fw, g).box(X1 - fw, YF + fw, Z0, X1, YB - fw, g);   // grille frame
  a.box(cx - 62, cy - 62, Z0 + 1, cx + 62, cy + 62, Z0 + 5);                                  // lens plate
  for (const [xa, xb] of [[X0 + fw, cx - 62], [cx + 62, X1 - fw]]) for (let x = xa + 3; x < xb - 5; x += 11) a.box(x, YF + fw, Z0 + 1, x + 5, YB - fw, Z0 + 6);   // slats
  for (const [ya, yb] of [[YF + fw, cy - 62], [cy + 62, YB - fw]]) for (let x = cx - 56; x < cx + 56; x += 11) a.box(x, ya, Z0 + 1, x + 5, yb, Z0 + 6);
  ring(a, cx, cy, Z0, Z0 + 7, 44, 54, 28);
  const dome = []; for (let i = 0; i <= 7; i++) { const t = i / 7 * Math.PI / 2; dome.push([46 * cos(t), Z0 + 8 - 8 * sin(t)]); }
  lathe(a, cx, cy, dome, 28);                                                                  // light lens
  a.box(X0 + 16, YF + 16, g, X1 - 16, YB - 16, Z1 - 40);                                       // housing
  a.cyl(cx, cy, Z1 - 40, Z1 - 12, 58, 28);                                                     // blower
  ring(a, cx, cy, Z1 - 14, Z1 - 12, 40, 58, 28);
  a.cyl(cx, cy, Z1 - 12, Z1, 40, 24);                                                          // duct collar
  for (const s of [-1, 1]) { a.box(s > 0 ? X1 - 24 : X0, cy - 22, g, s > 0 ? X1 : X0 + 24, cy + 22, g + 3); a.cyl(s > 0 ? X1 - 10 : X0 + 10, cy, g + 3, g + 6, 4, 8); }
  a.box(cx + 30, YB - 16 - 30, Z1 - 70, cx + 100, YB - 16, Z1 - 40);                          // wiring box
  a.outline(); a.rect(X0 + fw, YF + fw, X1 - fw, YB - fw, 'EQUIP-DETAIL'); a.circ(cx, cy, 54); a.circ(cx, cy, 40, 'EQUIP-DETAIL'); a.circ(cx, cy, 40, 'EQUIP-HIDDEN');
  for (let x = X0 + fw + 8; x < cx - 62; x += 22) a.line(x, YF + fw, x, YB - fw, 'EQUIP-DETAIL');
  for (let x = cx + 68; x < X1 - fw; x += 22) a.line(x, YF + fw, x, YB - fw, 'EQUIP-DETAIL');
  a.log('Added the slatted grille frame, light lens, housing, blower, duct collar and mounting ears (plan and 3D).');
}

/* ------------------------------------------------------------------ emergency light */
function emergency(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const hh = H * 0.5, f = D * 0.12, y0 = YF + 4;
  xprism(a, [[y0 + f, Z0], [YB, Z0], [YB, Z0 + hh], [y0 + f * 0.5, Z0 + hh], [y0, Z0 + hh - f * 0.8], [y0, Z0 + f * 0.6]], X0, X1);   // housing
  const rows = Math.max(3, Math.floor(hh / 14));
  for (let i = 0; i < rows; i++) for (const s of [0.5]) a.box(X0 + W * 0.18, YF + 0.5, Z0 + hh * 0.18 + i * (hh * 0.64 / rows), cx - W * 0.02, y0 + 0.5, Z0 + hh * 0.18 + i * (hh * 0.64 / rows) + hh * 0.64 / rows * 0.45);   // vent slots
  a.ycyl(YF + 1, y0 + 1, X0 + W * 0.12, Z0 + hh * 0.72, 4, 10);                                  // charge LED
  a.ycyl(YF + 1, y0 + 1, X1 - W * 0.14, Z0 + hh * 0.62, 7, 12);                                   // test button
  a.box(cx + W * 0.1, YF + 1.5, Z0 + hh * 0.12, X1 - W * 0.12, y0 + 1, Z0 + hh * 0.3);          // rating label
  const rH = Math.min(H * 0.19, W * 0.1), L = rH * 1.8;
  const xp = W / 2 - 0.86 * rH - 0.51 * L - 4;
  const piv = Z0 + hh + H * 0.06, py = cy + D * 0.05;
  for (const s of [-1, 1]) {
    const x = cx + s * xp, d = unit([s * 0.5, -0.75, 0.4]);
    a.cyl(x, py, Z0 + hh, piv - 2, rH * 0.2, 10);                                             // stalk
    a.ell(x, py, piv, rH * 0.45, rH * 0.45, rH * 0.45, 12, 7);                                // ball joint
    axis(a, [x, py, piv], d, L, rH * 0.85, rH, 18);                                          // lamp head
    const q = [x + d[0] * L, py + d[1] * L, piv + d[2] * L];
    axis(a, q, d, 3, rH * 1.08, rH * 1.08, 18);                                              // bezel
    axis(a, [q[0] + d[0] * 2.5, q[1] + d[1] * 2.5, q[2] + d[2] * 2.5], d, 1, rH * 0.8, rH * 0.8, 18);   // lens
    for (const k of [0.3, 0.55]) axis(a, [x + d[0] * L * k, py + d[1] * L * k, piv + d[2] * L * k], d, 2.4, rH * 1.0, rH * 1.0, 18);
    a.circ(x + d[0] * L * 0.8, py + d[1] * L * 0.8, rH, 'EQUIP-DETAIL');
  }
  a.rect(X0, YF, X1, YB); a.rect(X0, y0, X1, YB, 'EQUIP-DETAIL');
  a.log('Added the chamfered housing with vents, charge light, test button and label, and two adjustable lamp heads on ball joints (plan and 3D).');
}

/* ------------------------------------------------------------------ exit sign */
function exitSign(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const hang = /ceiling/i.test(name), dbl = /double/i.test(name);
  const capH = hang ? Math.min(H * 0.2, 30) : 0, zt = Z1 - capH;
  const fr = Math.max(5, Math.min(12, H * 0.07)), lip = Math.min(4, D * 0.2);
  a.box(X0, YF + lip, Z0, X1, YB - (dbl ? lip : 0), zt);                                         // housing
  const faces = dbl ? [[YF, YF + lip, -1], [YB - lip, YB, 1]] : [[YF, YF + lip, -1]];
  const lh = Math.min(0.78 * (zt - Z0 - 2 * fr), 0.8 * (W - 2 * fr) / 3.32), lw = 0.62 * lh, gap = 0.28 * lh, s = lh * 0.2;
  const total = 4 * lw + 3 * gap, zc = (Z0 + zt) / 2, zb = zc - lh / 2, zh = zc + lh / 2, xs = cx - total / 2;
  for (const [ya, yb, side] of faces) {
    a.box(X0, ya, Z0, X1, yb, Z0 + fr).box(X0, ya, zt - fr, X1, yb, zt).box(X0, ya, Z0 + fr, X0 + fr, yb, zt - fr).box(X1 - fr, ya, Z0 + fr, X1, yb, zt - fr);   // face frame
    const y0 = side < 0 ? ya + 0.3 : yb - lip, y1 = side < 0 ? ya + lip : yb - 0.3, L = (x0, z0, x1, z1) => a.box(x0, y0, z0, x1, y1, z1);
    let x = xs;
    L(x, zb, x + s, zh); L(x, zb, x + lw, zb + s); L(x, zc - s / 2, x + lw * 0.85, zc + s / 2); L(x, zh - s, x + lw, zh);   // E
    x += lw + gap;
    yprism(a, [[x, zb], [x + s * 1.1, zb], [x + lw, zh], [x + lw - s * 1.1, zh]], y0, y1);                                   // X
    yprism(a, [[x + lw - s * 1.1, zb], [x + lw, zb], [x + s * 1.1, zh], [x, zh]], y0, y1);
    x += lw + gap;
    L(x + lw / 2 - s / 2, zb, x + lw / 2 + s / 2, zh);                                                                       // I
    x += lw + gap;
    L(x, zh - s, x + lw, zh); L(x + lw / 2 - s / 2, zb, x + lw / 2 + s / 2, zh - s);                                         // T
    for (const sx of [-1, 1]) for (const zz of [Z0 + fr / 2, zt - fr / 2]) a.ycyl(y0 - (side < 0 ? 0 : 0), y1, sx < 0 ? X0 + fr * 0.6 : X1 - fr * 0.6, zz, Math.min(2.2, fr * 0.2), 10);   // screws
    if (side < 0 || dbl) { a.ycyl(y0, y1, cx + W * 0.36, Z0 + fr / 2, 2.4, 10); a.ycyl(y0, y1, cx - W * 0.36, Z0 + fr / 2, 1.8, 10); }   // test button + LED
  }
  for (let xx = X0 + W * 0.2; xx < X1 - W * 0.2; xx += 7) a.box(xx, YF + lip + 1, zt - 0.1, xx + 3, YB - (dbl ? lip : 0) - 1, zt);   // top vent grooves
  if (hang) {
    const r = Math.min(7, D * 0.3);
    a.cyl(cx, cy, zt, Z1 - 6, r, 12);                                                           // stem
    a.box(cx - 34, YF, Z1 - 6, cx + 34, YB, Z1);                                                // canopy plate
    for (const x of [cx - 24, cx + 24]) a.cyl(x, cy, Z1 - 7, Z1 - 6, Math.min(2.5, D * 0.1), 8);
  }
  a.rect(X0, YF, X1, YB); a.rect(X0 + fr, YF, X1 - fr, YB, 'EQUIP-DETAIL');
  if (hang) a.circ(cx, cy, Math.min(7, D * 0.3), 'EQUIP-DETAIL');
  a.line(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.line(X0, YB, X1, YF, 'EQUIP-DETAIL');
  a.log(`Added the housing, ${dbl ? 'two ' : ''}face frame${dbl ? 's' : ''} with raised EXIT lettering, screws, test button and LED${hang ? ', stem and canopy plate' : ''} (plan and 3D).`);
}

/* ------------------------------------------------------------------ flood and security lights */
function flood(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const two = /security/i.test(name), n = two ? 2 : 1;
  const hw = two ? 0.34 * W : 0.74 * W, Zc = Z0 + H * 0.5;
  const yHB = YB - D * 0.3, yHF = YF + D * 0.04, zb = Zc - 0.34 * H, zt = Zc + 0.3 * H;
  a.box(cx - W * 0.16, YB - 6, Z0 + H * 0.22, cx + W * 0.16, YB, Z1 - H * 0.22);                // wall plate
  for (const z of [Z0 + H * 0.3, Z1 - H * 0.3]) for (const x of [cx - W * 0.1, cx + W * 0.1]) a.ycyl(YB - 8, YB - 6, x, z, 3, 8);
  const slope = D * 0.14;
  for (let h = 0; h < n; h++) {
    const hx = two ? cx + (h ? 1 : -1) * 0.25 * W : cx, x0 = hx - hw / 2, x1 = hx + hw / 2;
    xprism(a, [[yHF, zb], [yHB, zb], [yHB, zt], [yHF + slope, zt]], x0, x1);                      // housing, sloped front
    const dy = slope, dz = zt - zb, len = Math.hypot(dy, dz), ny = -dz / len, nz = dy / len, g = 0.1;
    const P1 = [yHF + dy * g, zb + dz * g], P2 = [yHF + dy * (1 - g), zb + dz * (1 - g)], o = 3;
    xprism(a, [P1, P2, [P2[0] + ny * o, P2[1] + nz * o], [P1[0] + ny * o, P1[1] + nz * o]], x0 + 8, x1 - 8);   // glass
    xprism(a, [[yHF + ny * 5, zb - 1], [yHB, zb - 1], [yHB, zb + 4], [yHF + ny * 5, zb + 4]], x0, x1);   // bottom bezel
    a.box(x0, yHF + slope + ny * 5 + 0, zt, x1, yHB, zt + 2);                                      // top skin
    a.box(x0 + 2, yHF + slope + ny * 6, zt - 2, x0 + 8, yHF + slope + 1, zt + 1);
    a.box(x1 - 8, yHF + slope + ny * 6, zt - 2, x1 - 2, yHF + slope + 1, zt + 1);
    // visor hood over the glass
    a.box(x0 + 2, yHF + ny * 10, zt - 4, x1 - 2, yHF + slope + 2, zt - 1);
    for (let x = x0 + 8; x < x1 - 8; x += 12) a.box(x, yHF + slope + 8, zt + 2, x + 3.5, yHB - 6, zt + Math.min(14, H * 0.08));   // cooling fins
    // yoke
    a.box(x0 - 9, yHB, Zc - 6, x1 + 9, yHB + 8, Zc + 6);
    for (const sx of [-1, 1]) {
      const xe = sx < 0 ? x0 - 9 : x1 + 3;
      a.box(xe, (yHF + yHB) / 2 - 8, Zc - 9, xe + 6, yHB + 8, Zc + 9);
      a.xcyl(sx < 0 ? xe - 6 : xe + 6, sx < 0 ? xe + 6 : xe + 12, (yHF + yHB) / 2, Zc, 6, 10);   // pivot bolt
    }
    a.ycyl(yHB + 8, YB - 6, hx, Zc, Math.max(4, H * 0.04), 12);                                   // arm
    a.rect(x0, yHF, x1, yHB, 'EQUIP'); a.rect(x0 + 8, yHF + 1, x1 - 8, yHF + slope, 'EQUIP-DETAIL');
  }
  if (two) {
    a.ell(cx, yHB - 6, Zc + H * 0.34, W * 0.075, W * 0.075, W * 0.085, 14, 8);                    // motion-sensor dome
    a.ycyl(yHB - 34, yHB - 8, cx, Zc + H * 0.34, W * 0.035, 12); a.cyl(cx + W * 0.12, yHB - 10, Z0 + H * 0.84, Z0 + H * 0.92, 3, 8);
    a.box(cx - W * 0.1, yHB - 4, Zc + H * 0.34 - 4, cx + W * 0.1, yHB + 8, Zc + H * 0.34 + 4);
    a.circ(cx, yHB - 8, W * 0.06, 'EQUIP-DETAIL');
  }
  a.rect(cx - W * 0.16, YB - 6, cx + W * 0.16, YB, 'EQUIP-DETAIL');
  a.log(two ? 'Added the wall plate, yoke bar, two sloped-face LED lamp heads with glass, visors and cooling fins, and the motion-sensor dome (plan and 3D).'
    : 'Added the wall plate, arm and yoke, sloped-face lamp housing with glass, visor and cooling fins, and pivot bolts (plan and 3D).');
}

/* ------------------------------------------------------------------ high bay */
function highbay(a) {
  const { Z0, Z1, W, H, cx, cy } = a;
  const R = W / 2;
  const Zf0 = Z0 + 0.26 * H, Zd0 = Z0 + 0.5 * H, Zd1 = Z0 + 0.78 * H;
  lathe(a, cx, cy, [[0.4 * W, Zf0], [R, Z0 + 0.12 * H], [R, Z0], [R - 3, Z0], [R - 3, Z0 + 0.11 * H], [0.4 * W - 3, Zf0 - 3], [0.4 * W, Zf0]], 40);   // reflector bowl
  lathe(a, cx, cy, [[0, Z0 + 0.06 * H], [0.43 * W, Z0 + 0.06 * H], [0.43 * W, Z0 + 0.075 * H], [0, Z0 + 0.075 * H]], 36);        // lens
  for (const [rr, nn] of [[0.2 * W, 12], [0.32 * W, 20]]) for (let i = 0; i < nn; i++) { const t = i / nn * TAU; a.box(cx + rr * cos(t) - 4, cy + rr * sin(t) - 4, Z0 + 0.075 * H, cx + rr * cos(t) + 4, cy + rr * sin(t) + 4, Z0 + 0.075 * H + 3); }   // LED chips
  lathe(a, cx, cy, [[0, Zf0], [0.42 * W, Zf0], [0.42 * W, Zf0 + 4], [0, Zf0 + 4]], 36);
  const nf = 24, t = 3.2;
  for (let i = 0; i < nf; i++) {
    const g = i / nf * TAU, ux = cos(g), uy = sin(g), nx = -uy, ny = ux, r0 = 0.2 * W, r1 = 0.4 * W;
    a.prism([[cx + ux * r0 - nx * t, cy + uy * r0 - ny * t], [cx + ux * r1 - nx * t, cy + uy * r1 - ny * t], [cx + ux * r1 + nx * t, cy + uy * r1 + ny * t], [cx + ux * r0 + nx * t, cy + uy * r0 + ny * t]], Zf0 + 4, Zd0);
  }
  lathe(a, cx, cy, [[0, Zd0 - 4], [0.42 * W, Zd0 - 4], [0.42 * W, Zd0], [0, Zd0]], 36);
  lathe(a, cx, cy, [[0.2 * W, Zd0], [0.2 * W, Zd1], [0.17 * W, Zd1 + 3], [0, Zd1 + 3]], 32);   // driver housing
  ring(a, cx, cy, Zd0 + 0.07 * H, Zd0 + 0.07 * H + 3, 0.2 * W, 0.215 * W, 32);
  for (let i = 0; i < 4; i++) { const g = i * Math.PI / 2 + 0.4; a.cyl(cx + 0.18 * W * cos(g), cy + 0.18 * W * sin(g), Zd1 + 3, Zd1 + 6, 3, 8); }
  const rr = Math.min(0.075 * H, 16), zr = Z1 - rr - 3;
  const pts = []; for (let i = 0; i <= 16; i++) { const g = i / 16 * TAU; pts.push([cx + rr * cos(g), cy, zr + rr * sin(g)]); }
  a.tube(pts, pts.map(() => 3), 8);                                                             // eye bolt ring
  a.cyl(cx, cy, Zd1 + 3, zr - rr + 2, 5, 10);
  a.cyl(cx + 0.205 * W, cy, Zd0 + 4, Zd1 - 2, 2.5, 8);
  a.circ(cx, cy, R); a.circ(cx, cy, 0.43 * W, 'EQUIP-DETAIL'); a.circ(cx, cy, 0.2 * W, 'EQUIP-DETAIL');
  for (let i = 0; i < 12; i++) { const g = i / 12 * TAU; a.line(cx + 0.2 * W * cos(g), cy + 0.2 * W * sin(g), cx + 0.4 * W * cos(g), cy + 0.4 * W * sin(g), 'EQUIP-DETAIL'); }
  a.log('Added the reflector bowl with lens and LED rings, 24 radial heat-sink fins, driver housing and the eye-bolt hanger (plan and 3D).');
}

/* ------------------------------------------------------------------ lanterns */
function lanternBody(a, cx, cy, w, z0, h) {
  const hw = w / 2, pt = Math.max(3.5, w * 0.05);
  a.box(cx - hw, cy - hw, z0, cx + hw, cy + hw, z0 + h * 0.08);
  a.box(cx - hw * 0.86, cy - hw * 0.86, z0 + h * 0.08, cx + hw * 0.86, cy + hw * 0.86, z0 + h * 0.12);
  const zb = z0 + h * 0.12, zt = z0 + h * 0.7;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x0 = sx < 0 ? cx - hw : cx + hw - pt, y0 = sy < 0 ? cy - hw : cy + hw - pt;
    a.box(x0, y0, zb, x0 + pt, y0 + pt, zt);                                                      // corner post
  }
  for (const s of [-1, 1]) {
    a.box(cx - hw + pt, cy + s * (hw - pt * 0.5) - 0.8, zb, cx + hw - pt, cy + s * (hw - pt * 0.5) + 0.8, zt);     // glass panes
    a.box(cx + s * (hw - pt * 0.5) - 0.8, cy - hw + pt, zb, cx + s * (hw - pt * 0.5) + 0.8, cy + hw - pt, zt);
    a.box(cx - hw + pt, cy + s * hw - (s < 0 ? 0 : pt * 0.7), zb + (zt - zb) * 0.5 - 1, cx + hw - pt, cy + s * hw + (s < 0 ? pt * 0.7 : 0), zb + (zt - zb) * 0.5 + 1);   // mid rails
  }
  a.box(cx - hw, cy - hw, zt, cx + hw, cy + hw, zt + h * 0.04);
  const z1 = zt + h * 0.04, R2 = hw * SQ2;
  lathe(a, cx, cy, [[R2, z1], [R2 * 0.86, z1 + h * 0.04], [R2 * 0.46, z1 + h * 0.12], [R2 * 0.2, z1 + h * 0.17]], 4, Math.PI / 4);   // roof
  const zr = z1 + h * 0.17;
  a.cyl(cx, cy, zr - 1, zr + h * 0.04, w * 0.04, 10);
  a.ell(cx, cy, zr + h * 0.06, w * 0.07, w * 0.07, w * 0.07, 12, 8);                              // finial
  a.ell(cx, cy, z0 + h * 0.4, w * 0.18, w * 0.18, h * 0.16, 12, 8);                               // lamp
  a.cyl(cx, cy, zb, z0 + h * 0.25, w * 0.05, 10);
}
function lantern(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  if (/wall/i.test(name)) {
    const wl = Math.min(W * 0.8, D * 0.62), by = YB - 28 - wl / 2;
    a.box(cx - W * 0.2, YB - 5, Z0 + H * 0.2, cx + W * 0.2, YB, Z1 - H * 0.1);                    // back plate
    for (const z of [Z0 + H * 0.28, Z1 - H * 0.18]) for (const x of [cx - W * 0.1, cx + W * 0.1]) a.ycyl(YB - 7, YB - 5, x, z, 3, 8);
    const zl = Z0 + H * 0.06, hl = H * 0.82;
    lanternBody(a, cx, by, wl, zl, hl);
    const zm = zl + hl * 0.78;
    bent(a, [[cx, YB - 5, zm + 4], [cx, YB - 14, zm + 6], [cx, by + wl / 2 + 6, zm + 4]], 4, 8);   // arm
    a.tube([[cx, YB - 8, zm - 24], [cx, by + wl / 2 + 2, zm - 4]], [3.5, 3.5], 8);                  // brace
    a.rect(cx - W * 0.2, YB - 5, cx + W * 0.2, YB); a.rect(cx - wl / 2, by - wl / 2, cx + wl / 2, by + wl / 2); a.line(cx - wl / 2, by - wl / 2, cx + wl / 2, by + wl / 2, 'EQUIP-DETAIL'); a.line(cx - wl / 2, by + wl / 2, cx + wl / 2, by - wl / 2, 'EQUIP-DETAIL');
    a.log('Added the back plate, bracket arm and brace, and the lantern cage with glass panes, roof, finial and lamp (plan and 3D).');
    return;
  }
  const w = Math.min(W, D) * 0.8, postH = H * 0.34, ph = H - postH;
  lathe(a, cx, cy, [[0, Z0], [W * 0.42, Z0], [W * 0.42, Z0 + 6], [W * 0.2, Z0 + 14], [W * 0.1, Z0 + 40], [W * 0.1, Z0 + postH * 0.8], [W * 0.14, Z0 + postH * 0.84], [W * 0.14, Z0 + postH * 0.9], [W * 0.1, Z0 + postH * 0.93], [W * 0.1, Z0 + postH - 6], [0, Z0 + postH - 6]], 28);   // post with base flare
  ring(a, cx, cy, Z0 + postH - 6, Z0 + postH, 0, w * 0.48, 4);
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + Math.PI / 4; a.cyl(cx + cos(t) * W * 0.32, cy + sin(t) * W * 0.32, Z0 + 6, Z0 + 12, 5, 8); }   // anchor nuts
  lanternBody(a, cx, cy, w, Z0 + postH, ph);
  a.rect(cx - w / 2, cy - w / 2, cx + w / 2, cy + w / 2); a.circ(cx, cy, W * 0.42, 'EQUIP-DETAIL'); a.circ(cx, cy, W * 0.1);
  a.line(cx - w / 2, cy - w / 2, cx + w / 2, cy + w / 2, 'EQUIP-DETAIL'); a.line(cx - w / 2, cy + w / 2, cx + w / 2, cy - w / 2, 'EQUIP-DETAIL');
  a.log('Added the flared post and base with anchor nuts, and the lantern cage with glass panes, mid rails, roof, finial and lamp (plan and 3D).');
}

/* ------------------------------------------------------------------ bollard light */
function bollard(a) {
  const { X0, X1, Z0, Z1, W, H, cx, cy } = a;
  const R = W / 2, rs = W * 0.3;
  a.box(cx - R * 0.8, cy - R * 0.8, Z0, cx + R * 0.8, cy + R * 0.8, Z0 + 10);                      // base plate
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(cx + sx * R * 0.62, cy + sy * R * 0.62, Z0 + 10, Z0 + 22, 6, 6); a.cyl(cx + sx * R * 0.62, cy + sy * R * 0.62, Z0 + 22, Z0 + 26, 4, 6); }
  lathe(a, cx, cy, [[0, Z0 + 10], [R * 0.52, Z0 + 10], [R * 0.5, Z0 + 28], [rs * 1.06, Z0 + 0.1 * H], [rs, Z0 + 0.12 * H], [0, Z0 + 0.12 * H]], 28);   // base cover
  const zl0 = Z0 + 0.6 * H, zl1 = Z0 + 0.84 * H;
  lathe(a, cx, cy, [[rs, Z0 + 0.12 * H], [rs, zl0], [rs * 1.08, zl0], [rs * 1.08, zl0 + 5], [rs * 0.9, zl0 + 5], [0, zl0 + 5]], 28);   // shaft
  ring(a, cx, cy, Z0 + 0.3 * H, Z0 + 0.3 * H + 5, rs, rs * 1.08, 28);
  lathe(a, cx, cy, [[0, zl0 + 5], [rs * 0.88, zl0 + 5], [rs * 0.88, zl1 - 5], [0, zl1 - 5]], 28);   // lens column
  for (let i = 0; i < 4; i++) { const z = zl0 + 8 + i * ((zl1 - zl0 - 18) / 3); lathe(a, cx, cy, [[rs * 0.8, z], [rs * 1.14, z + 4], [rs * 1.14, z + 5.5], [rs * 0.8, z + 2]], 28); }   // louvers
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + Math.PI / 4; a.cyl(cx + cos(t) * rs * 0.96, cy + sin(t) * rs * 0.96, zl0 + 5, zl1 - 5, 3, 6); }   // lens posts
  lathe(a, cx, cy, [[rs * 1.08, zl1 - 5], [rs * 1.15, zl1], [R * 0.92, zl1 + 4], [R * 0.7, Z1 - 10], [rs * 0.5, Z1 - 3], [0, Z1]], 32);   // cap
  a.circ(cx, cy, R * 0.8 * 0.9, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.92); a.circ(cx, cy, rs, 'EQUIP-DETAIL');
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.circ(cx + sx * R * 0.62, cy + sy * R * 0.62, 6, 'EQUIP-DETAIL');
  a.log('Added the base plate with anchor bolts, flared base cover, shaft, lens column with louvers and the domed cap (plan and 3D).');
}

/* ------------------------------------------------------------------ table */
export default [
  [/^Generic (2x2|2x4) troffer/i, (a) => troffer(a)],
  [/^Generic (LED strip light|cove light strip|cove light)/i, (a, n) => (/cove/i.test(n) ? cove(a) : linear(a, 'strip'))],
  [/^Generic strip light/i, (a) => linear(a, 'surface')],
  [/^Generic linear ceiling fixture/i, (a) => linear(a, 'surface')],
  [/^Generic linear pendant/i, (a) => linear(a, 'pendant')],
  [/^Generic lighting track|^Generic track lighting/i, (a, n) => track(a, n)],
  [/^Generic track light head/i, (a) => trackHeadSingle(a)],
  [/^Generic recessed downlight/i, (a) => downlight(a)],
  [/^Generic surface ceiling light/i, (a) => surfaceLight(a)],
  [/^Generic pendant light/i, (a) => pendant(a)],
  [/^Generic chandelier/i, (a, n) => chandelier(a, n)],
  [/^Generic ceiling fan/i, (a, n) => fan(a, n)],
  [/^Generic exhaust fan light/i, (a) => exhaust(a)],
  [/^Generic emergency light/i, (a) => emergency(a)],
  [/^Generic exit sign/i, (a, n) => exitSign(a, n)],
  [/^Generic (exterior flood light|flood light|security light)/i, (a, n) => flood(a, n)],
  [/^Generic high bay/i, (a) => highbay(a)],
  [/^Generic (lantern|post lantern)/i, (a, n) => lantern(a, n)],
  [/^Generic bollard light/i, (a) => bollard(a)],
];
