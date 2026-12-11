#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * storefront-door-pair.mjs — "Generic aluminum storefront door pair, 6 ft", version 2 (crafted).
 * Own code and own numbers; a pair of wide-stile glazed aluminum doors in a 2 x 4 in. frame with offset pivots, glass lites held by gaskets and snap-in
 * stops, ladder pulls (front), surface vertical-rod exit devices (back), overhead closers, meeting-stile pile weatherstrip, ADA saddle threshold.
 * mm, z up, plan front at -Y (the doors swing out to -Y), back at y = 0.
 *
 *   node tools/library/detail/storefront-door-pair.mjs [--out <dir>] [--parts <file>]
 *
 * Writes <dir>/generic-aluminum-storefront-door-pair-6-ft.item.json (default tools/library/seed/crafted) and, with --parts, a JSON of the part
 * names, colors and triangle ranges (for the scratchpad renders; not part of the item).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const R = (v) => Math.round(v * 1000) / 1000;

// ---------------------------------------------------------------------------------------------------- parameters (mm)
const P = {
  W: 1828.8, D: 101.6, H: 2133.6,
  jamb: 50.8, head: 50.8, thr: 12.7,           // frame face widths, saddle height
  fin: 12.7, finY: [-19.5, -6.8],              // door stop fin: projection, y span (behind the door)
  yB: -22, T: 44.45,                           // door back face, door thickness (1-3/4 in.)
  gapJ: 3.2, gapM: 6.4,                        // jamb and meeting clearances
  stile: 127, topRail: 139.7, botRail: 241.3,  // wide stile 5 in., top rail 5-1/2 in., ADA bottom rail 9-1/2 in.
  zBot: 19.0,                                  // door bottom above floor (saddle + sweep clearance)
  pocket: 13, leg: 12, glass: 6.35, gask: 1.5, // glass bite and back leg
  seg: 24,
};
const half = P.W / 2, jin = half - P.jamb;     // jamb inner face at +-863.6
const zHeadIn = P.H - P.head;                   // 2082.8
const zTop = zHeadIn - P.gapJ;                  // door top
const leafW = (2 * jin - 2 * P.gapJ - P.gapM) / 2;
const yF = P.yB - P.T;
const yMid = P.yB - P.T / 2;

// ---------------------------------------------------------------------------------------------------- mesh kit
const parts = [];   // {name, color, V:[], F:[]}
let cur = null;
function part(name, color) { cur = { name, color, V: [], F: [] }; parts.push(cur); return cur; }
function vol(V, F) { let s = 0; for (const [a, b, c] of F) { const p = V[a], q = V[b], r = V[c]; s += p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]); } return s / 6; }
/** add a solid {V,F}; orient it outward by its own volume sign; drop zero-area triangles */
function add(sol) {
  let { V, F } = sol;
  F = F.filter(([a, b, c]) => { const p = V[a], q = V[b], r = V[c]; const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-9; });
  if (vol(V, F) < 0) F = F.map(([a, b, c]) => [a, c, b]);
  const o = cur.V.length;
  for (const v of V) cur.V.push(v);
  for (const f of F) cur.F.push([f[0] + o, f[1] + o, f[2] + o]);
  return cur;
}
function earClip(poly) {   // poly [[a,b]] CCW → index triples
  const n = poly.length, idx = [...Array(n).keys()], out = [];
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const inTri = (p, a, b, c) => cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(poly[a], poly[b], poly[c]) <= 1e-9) continue;
      let ok = true;
      for (const j of idx) { if (j === a || j === b || j === c) continue; if (inTri(poly[j], poly[a], poly[b], poly[c])) { ok = false; break; } }
      if (!ok) continue;
      out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}
const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s; };
/** extrude a simple polygon [[a,b]] from t0 to t1 through fn(a,b,t) → [x,y,z] */
function extrude(poly, fn, t0, t1) {
  if (area2(poly) < 0) poly = [...poly].reverse();
  const n = poly.length, V = [], F = [];
  for (const [a, b] of poly) V.push(fn(a, b, t0));
  for (const [a, b] of poly) V.push(fn(a, b, t1));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([i, j, n + j], [i, n + j, n + i]); }
  for (const [a, b, c] of earClip(poly)) { F.push([a, c, b]); F.push([n + a, n + b, n + c]); }
  return { V, F };
}
/** loops of equal length stacked → closed solid (fan caps through the centroid) */
function stack(layers, capA = true, capB = true) {
  const V = [], F = [], n = layers[0].length;
  for (const L of layers) for (const p of L) V.push(p);
  for (let k = 0; k < layers.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = k * n + i, b = k * n + j, c = (k + 1) * n + j, d = (k + 1) * n + i; F.push([a, b, c], [a, c, d]); }
  const cap = (L, k, rev) => { const c = [0, 0, 0]; for (const p of L) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } const ci = V.length; V.push(c.map((v) => v / n)); for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push(rev ? [ci, k * n + j, k * n + i] : [ci, k * n + i, k * n + j]); } };
  if (capA) cap(layers[0], 0, true);
  if (capB) cap(layers[layers.length - 1], layers.length - 1, false);
  return { V, F };
}
function rrLoop(x0, x1, y0, y1, r, seg) {   // CCW rounded rectangle
  const o = [], c = [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]];
  for (const [cx, cy, a0] of c) for (let s = 0; s <= seg; s++) { const a = ((a0 + (90 * s) / seg) * Math.PI) / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return o;
}
/** box with all edges and corners rounded by r (seg steps) */
function rbox(x0, x1, y0, y1, z0, z1, r, seg = 3) {
  r = Math.min(r, (x1 - x0) / 2 - 1e-3, (y1 - y0) / 2 - 1e-3, (z1 - z0) / 2 - 1e-3);
  const layers = [];
  for (let j = 0; j <= seg; j++) { const f = (j / seg) * Math.PI / 2, ins = r * (1 - Math.sin(f)), z = z0 + r * (1 - Math.cos(f)), rad = Math.max(r - ins, 0.02); layers.push(rrLoop(x0 + ins, x1 - ins, y0 + ins, y1 - ins, rad, seg).map(([x, y]) => [x, y, z])); }
  for (let j = seg; j >= 0; j--) { const f = (j / seg) * Math.PI / 2, ins = r * (1 - Math.sin(f)), z = z1 - r * (1 - Math.cos(f)), rad = Math.max(r - ins, 0.02); layers.push(rrLoop(x0 + ins, x1 - ins, y0 + ins, y1 - ins, rad, seg).map(([x, y]) => [x, y, z])); }
  return stack(layers);
}
const box = (x0, x1, y0, y1, z0, z1) => stack([[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]]);
/** round bar from p0 to p1, radius r, rounded ends (fr = fillet radius, 0 = flat) */
function bar(p0, p1, r, seg = P.seg, fr = 0, fs = 3) {
  const ax = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(...ax), u = ax.map((v) => v / L);
  const t = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let e1 = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; const l1 = Math.hypot(...e1); e1 = e1.map((v) => v / l1);
  const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  const ring = (s, rad) => { const o = []; for (let i = 0; i < seg; i++) { const a = (2 * Math.PI * i) / seg; o.push([p0[0] + u[0] * s + rad * (Math.cos(a) * e1[0] + Math.sin(a) * e2[0]), p0[1] + u[1] * s + rad * (Math.cos(a) * e1[1] + Math.sin(a) * e2[1]), p0[2] + u[2] * s + rad * (Math.cos(a) * e1[2] + Math.sin(a) * e2[2])]); } return o; };
  const layers = [];
  if (fr > 0) { fr = Math.min(fr, r, L / 2); for (let j = 0; j <= fs; j++) { const f = (j / fs) * Math.PI / 2; layers.push(ring(fr * (1 - Math.cos(f)), Math.max(r - fr * (1 - Math.sin(f)), 0.02))); } for (let j = fs; j >= 0; j--) { const f = (j / fs) * Math.PI / 2; layers.push(ring(L - fr * (1 - Math.cos(f)), Math.max(r - fr * (1 - Math.sin(f)), 0.02))); } }
  else layers.push(ring(0, r), ring(L, r));
  return stack(layers);
}
/** a mitered ring (glazing stop, gasket, door body) around a rectangular opening. profile = [[u, y, k]] (offset = u + k*sideWidth, y local through the thickness) */
function ring(profile, op, w) {
  const V = [], F = [], n = profile.length;
  const P4 = profile.map(([u, ly, k]) => {
    const ol = u + k * w.l, orr = u + k * w.r, ob = u + k * w.b, ot = u + k * w.t, y = P.yB - ly;
    return [[op.x0 - ol, y, op.z0 - ob], [op.x1 + orr, y, op.z0 - ob], [op.x1 + orr, y, op.z1 + ot], [op.x0 - ol, y, op.z1 + ot]];
  });
  for (const c of P4) for (const p of c) V.push(p);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (let c = 0; c < 4; c++) { const d = (c + 1) % 4, a = i * 4 + c, b = i * 4 + d, e = j * 4 + d, f = j * 4 + c; F.push([a, b, e], [a, e, f]); } }
  return { V, F };
}
const arcPts = (cx, cy, r, a0, a1, n, uk = 0) => { const o = []; for (let s = 0; s <= n; s++) { const a = ((a0 + ((a1 - a0) * s) / n) * Math.PI) / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };

// ---------------------------------------------------------------------------------------------------- colors for the review renders
const C = { frame: '#9aa3ab', door: '#aeb7bf', glass: '#7fb6d4', gasket: '#23262a', stop: '#c4ccd3', hw: '#d6d9dc', hwDark: '#4a4f55', pile: '#2d3034', thr: '#838c94', pivot: '#707880', fast: '#e8e8e8' };

// ---------------------------------------------------------------------------------------------------- frame
function frame() {
  // jambs: plan section extruded up the opening. x measured from the outer face; the stop fin sits behind the door
  for (const s of [-1, 1]) {
    part(s < 0 ? 'Jamb, hinge left' : 'Jamb, hinge right', C.frame);
    const o = s * half, i = s * jin, fi = s * (jin - P.fin);
    const pl = [[o, -P.D], [i, -P.D], [i, P.finY[0]], [fi, P.finY[0]], [fi, P.finY[1]], [i, P.finY[1]], [i, 0], [o, 0]];
    add(extrude(pl, (a, b, t) => [a, b, t], 0, zHeadIn));
    part(s < 0 ? 'Stop weatherstrip, left jamb' : 'Stop weatherstrip, right jamb', C.gasket);
    const g = [[i, P.finY[0]], [fi, P.finY[0]], [fi, P.yB], [i, P.yB]];
    add(extrude(g, (a, b, t) => [a, b, t], P.thr, zHeadIn - P.fin));
  }
  part('Head', C.frame);
  add(extrude([[-P.D, zHeadIn], [-P.D, P.H], [0, P.H], [0, zHeadIn], [P.finY[1], zHeadIn], [P.finY[1], zHeadIn - P.fin], [P.finY[0], zHeadIn - P.fin], [P.finY[0], zHeadIn]], (a, b, t) => [t, a, b], -half, half));
  part('Stop weatherstrip, head', C.gasket);
  add(extrude([[P.finY[0], zHeadIn - P.fin], [P.yB, zHeadIn - P.fin], [P.yB, zHeadIn], [P.finY[0], zHeadIn]], (a, b, t) => [t, a, b], -jin + P.fin, jin - P.fin));
  // saddle threshold, ADA bevels both sides, plus shallow ribs on top
  part('Saddle threshold', C.thr);
  add(extrude([[-P.D, 0], [0, 0], [0, 2], [-25.4, P.thr], [-76.2, P.thr], [-P.D, 2]], (a, b, t) => [t, a, b], -jin, jin));
  part('Threshold ribs', C.thr);
  for (let i = 0; i < 7; i++) { const y = -76.2 + 4 + i * 6; add(box(-jin, jin, y, y + 2.2, P.thr, P.thr + 1.0)); }
  part('Threshold fasteners', C.fast);
  for (const x of [-780, -520, -260, 260, 520, 780]) for (const y of [-33, -66]) add(bar([x, y, P.thr + 1.0], [x, y, P.thr + 1.0 + 1.2], 4.2, 20, 0.6, 2));
}

// ---------------------------------------------------------------------------------------------------- one leaf
function leaf(s) {
  const nm = s < 0 ? 'left' : 'right';
  const x0 = s < 0 ? -jin + P.gapJ : P.gapM / 2, x1 = x0 + leafW;
  const hinge = s < 0 ? x0 : x1, meet = s < 0 ? x1 : x0, toMeet = s < 0 ? 1 : -1;
  const op = { x0: x0 + P.stile, x1: x1 - P.stile, z0: P.zBot + P.botRail, z1: zTop - P.topRail };
  const w = { l: P.stile, r: P.stile, b: P.botRail, t: P.topRail };
  const px = hinge + toMeet * P.T / 2;                    // pivot axis, 22 mm in from the hinge edge, mid thickness
  // door body: stiles and rails as one mitered tube ring with the glass pocket on the front side
  part('Door ' + nm + ': stiles and rails', C.door);
  const rr = 3, T = P.T, pk = P.pocket, lg = P.leg;
  const pr = [[0, 0, 0]];
  for (let q = 0; q <= 4; q++) { const th = (q / 4) * Math.PI / 2; pr.push([-rr + rr * Math.sin(th), rr - rr * Math.cos(th), 1]); }
  for (let q = 0; q <= 4; q++) { const th = (q / 4) * Math.PI / 2; pr.push([-rr + rr * Math.cos(th), T - rr + rr * Math.sin(th), 1]); }
  pr.push([pk, T, 0], [pk, lg, 0], [0, lg, 0]);
  // note: the outer arc points have k = 1 (offset = u + side width); the pocket points have k = 0
  add(ring(pr, op, w));
  part('Door ' + nm + ': glass', C.glass);
  add(rbox(op.x0 - lg, op.x1 + lg, P.yB - (lg + 1.5 + P.glass), P.yB - (lg + 1.5), op.z0 - lg, op.z1 + lg, 0.8, 2));
  part('Door ' + nm + ': glazing gaskets', C.gasket);
  add(ring([[-1, lg, 0], [lg + 0.5, lg, 0], [lg + 0.5, lg + 1.5, 0], [-1, lg + 1.5, 0]], op, w));
  add(ring([[-4, lg + 1.5 + P.glass, 0], [lg + 0.5, lg + 1.5 + P.glass, 0], [lg + 0.5, lg + 3 + P.glass, 0], [-4, lg + 3 + P.glass, 0]], op, w));
  part('Door ' + nm + ': beveled glazing stops', C.stop);
  const y0 = lg + 3 + P.glass;   // 21.35
  add(ring([[pk, y0, 0], [-6, y0, 0], [-6, y0 + 3.65, 0], [0, T, 0], [pk, T, 0]], op, w));
  // bottom sweep
  part('Door ' + nm + ': bottom sweep', C.gasket);
  add(rbox(x0 + 70, x1 - 3, P.yB - 36, P.yB - 8, P.zBot - 5, P.zBot, 1.2, 2));
  // pile weatherstrip in the meeting stile (two lines, full height)
  part('Door ' + nm + ': meeting stile pile', C.pile);
  for (const ly of [14, 31]) { const a = s < 0 ? x1 : x0 - 3.0, b = s < 0 ? x1 + 3.0 : x0; add(box(a, b, P.yB - ly - 2.2, P.yB - ly + 2.2, P.zBot + 10, zTop - 10)); }
  // top and bottom offset pivots
  part('Door ' + nm + ': offset pivots', C.pivot);
  const ya = P.yB - 8, yb = P.yB - 36;
  add(rbox(px - 36, px + 36, yb, ya, zTop, zHeadIn, 1.0, 2));                        // top pivot plate (head side)
  add(bar([px, yMid, zTop - 14], [px, yMid, zTop], 9.5, 24, 0, 1));                   // pin into the top rail
  add(rbox(Math.min(hinge - toMeet * 1.0, px + toMeet * 60), Math.max(hinge - toMeet * 1.0, px + toMeet * 60), yb, ya, P.thr, P.thr + 3.5, 1.0, 2));   // floor pivot plate on the saddle
  add(bar([px, yMid, P.thr + 3.5], [px, yMid, P.zBot], 14, 28, 1.5, 2));             // bearing
  // ladder pull (front), on the meeting stile center
  const pxm = meet - toMeet * (P.stile / 2), zc = 1016;
  part('Door ' + nm + ': ladder pull', C.hw);
  const ay = yF - 24.6;
  add(bar([pxm, ay, zc - 165], [pxm, ay, zc + 165], 9.525, 32, 6, 4));
  for (const dz of [-114.3, 114.3]) add(bar([pxm, yF, zc + dz], [pxm, ay, zc + dz], 6.35, 20, 0, 1));
  part('Door ' + nm + ': ladder pull bolts', C.fast);
  for (const dz of [-114.3, 114.3]) add(bar([pxm, P.yB, zc + dz], [pxm, P.yB + 1.8, zc + dz], 5.5, 20, 0.8, 2));
  // exit device on the back: surface vertical rods, rail and touch pad
  part('Door ' + nm + ': exit device rail and pad', C.hwDark);
  const xa = hinge + toMeet * 55, xb = meet - toMeet * 22, lo = Math.min(xa, xb), hi = Math.max(xa, xb);
  add(rbox(lo, hi, P.yB, P.yB + 8, zc - 32, zc + 32, 2.0, 2));                       // mounting channel, 8 deep
  add(rbox(lo + 22, hi - 22, P.yB + 8, P.yB + 19, zc - 25, zc + 25, 4.5, 3));        // touch pad
  part('Door ' + nm + ': exit device end caps and latch case', C.hw);
  const capw = 24;
  add(rbox(toMeet > 0 ? lo : hi - capw, toMeet > 0 ? lo + capw : hi, P.yB, P.yB + 19, zc - 32, zc + 32, 3.5, 3));   // hinge end cap
  add(rbox(toMeet > 0 ? hi - 60 : lo, toMeet > 0 ? hi : lo + 60, P.yB, P.yB + 19, zc - 32, zc + 32, 3.5, 3));       // latch case
  part('Door ' + nm + ': exit device rods and latches', C.hwDark);
  add(rbox(pxm - 11, pxm + 11, P.yB, P.yB + 6, zc + 32, zTop - 95, 1.5, 2));        // top rod cover
  add(rbox(pxm - 11, pxm + 11, P.yB, P.yB + 6, P.zBot + 100, zc - 32, 1.5, 2));     // bottom rod cover
  add(rbox(pxm - 17, pxm + 17, P.yB, P.yB + 14, zTop - 95, zTop - 40, 3.0, 3));     // top latch housing
  add(rbox(pxm - 17, pxm + 17, P.yB, P.yB + 14, P.zBot + 45, P.zBot + 100, 3.0, 3)); // bottom latch housing
  part('Door ' + nm + ': exit device fasteners', C.fast);
  const eL = toMeet > 0 ? lo + 12 : hi - 12, eR = toMeet > 0 ? hi - 12 : lo + 12;
  for (const [x, z, y] of [[eL, zc + 20, 19], [eL, zc - 20, 19], [eR, zc + 20, 19], [eR, zc - 20, 19], [pxm, zTop - 70, 14], [pxm, P.zBot + 70, 14]]) add(bar([x, P.yB + y, z], [x, P.yB + y + 1.5, z], 5, 20, 0.8, 2));
  // overhead closer, surface mounted on the back of the top rail, parallel arm to a shoe on the head
  part('Door ' + nm + ': closer body', C.hwDark);
  const cx0 = hinge + toMeet * 85, cx1 = cx0 + toMeet * 270, cl = Math.min(cx0, cx1), ch = Math.max(cx0, cx1);
  const cz0 = 2000, cz1 = 2050;
  add(rbox(cl, ch, P.yB, P.yB + 20, cz0, cz1, 6, 4));
  part('Door ' + nm + ': closer cover plates and valves', C.hw);
  add(rbox(cl + 6, ch - 6, P.yB + 20, P.yB + 21.2, cz0 + 6, cz1 - 6, 0.4, 1));
  const sx = cx1 - toMeet * 24;
  for (const dx of [50, 110]) add(bar([cl + dx, P.yB + 20, (cz0 + cz1) / 2 - 10], [cl + dx, P.yB + 22, (cz0 + cz1) / 2 - 10], 4, 16, 0.6, 1));
  part('Door ' + nm + ': closer arms and shoe', C.hw);
  add(bar([sx, P.yB + 8, cz1], [sx, P.yB + 8, cz1 + 4], 6.5, 24, 0.8, 1));
  const zA = cz1 + 4;      // arm plane
  const armBar = (xa_, ya_, xb_, yb_, wd) => { const dx = xb_ - xa_, dy = yb_ - ya_, L = Math.hypot(dx, dy), nx = -dy / L * wd / 2, ny = dx / L * wd / 2; return extrude([[xa_ + nx, ya_ + ny], [xb_ + nx, yb_ + ny], [xb_ - nx, yb_ - ny], [xa_ - nx, ya_ - ny]], (a, b, t) => [a, b, t], zA, zA + 4); };
  const ex = sx + toMeet * 110, ey = P.yB + 8, shx = sx + toMeet * 38, shy = -4;
  add(armBar(sx, ey, ex, ey, 14));
  add(armBar(ex, ey, shx, shy, 6));
  add(bar([ex, ey, zA - 1], [ex, ey, zA + 6.5], 5, 20, 0.8, 1));
  add(rbox(shx - 12, shx + 12, shy - 2.4, shy + 2.4, zA - 1, zHeadIn, 0.8, 1));      // shoe plate on the head soffit
  return { x0, x1, px, pxm };
}

// ---------------------------------------------------------------------------------------------------- key cylinder on the right leaf, front
function cylinder(L) {
  part('Door right: key cylinder and rosette', C.hw);
  const x = L.pxm, z = 760;
  add(bar([x, yF, z], [x, yF - 3.5, z], 17, 32, 1.2, 2));
  add(bar([x, yF - 3.5, z], [x, yF - 10, z], 11.5, 28, 1.5, 2));
  part('Door right: key cylinder face', C.hwDark);
  add(box(x - 1.0, x + 1.0, yF - 10.05, yF - 10.5, z - 5, z + 5));
}

// ---------------------------------------------------------------------------------------------------- build
frame();
const LL = leaf(-1), LR = leaf(1);
cylinder(LR);

// ---------------------------------------------------------------------------------------------------- plan (mm, back at y = 0, front -Y)
const E = [];
const poly = (layer, pts, closed = true) => E.push({ type: 'poly', layer, color: null, closed, pts: pts.map(([x, y]) => [R(x), R(y)]) });
const line = (layer, x1, y1, x2, y2) => E.push({ type: 'line', layer, color: null, x1: R(x1), y1: R(y1), x2: R(x2), y2: R(y2) });
const circ = (layer, x, y, r) => E.push({ type: 'circle', layer, color: null, x: R(x), y: R(y), r: R(r) });
const arc = (layer, x, y, r, a0, a1) => E.push({ type: 'arc', layer, color: null, x: R(x), y: R(y), r: R(r), a0, a1 });
for (const s of [-1, 1]) {
  const o = s * half, i = s * jin, fi = s * (jin - P.fin);
  poly('EQUIP', [[o, -P.D], [i, -P.D], [i, P.finY[0]], [fi, P.finY[0]], [fi, P.finY[1]], [i, P.finY[1]], [i, 0], [o, 0]]);
}
line('EQUIP', -jin, 0, jin, 0); line('EQUIP', -jin, -P.D, jin, -P.D);          // head and threshold edges seen from above
line('EQUIP-DETAIL', -jin, -25.4, jin, -25.4); line('EQUIP-DETAIL', -jin, -76.2, jin, -76.2);   // saddle bevel breaks
for (const L of [LL, LR]) {
  const hinge = L === LL ? L.x0 : L.x1;
  poly('EQUIP', [[L.x0, P.yB], [L.x1, P.yB], [L.x1, yF], [L.x0, yF]]);
  for (const ly of [13.5, 19.85]) { const lg = ly; line('EQUIP-DETAIL', L.x0 + P.stile, P.yB - lg, L.x1 - P.stile, P.yB - lg); }  // glass lines
  line('EQUIP-DETAIL', L.x0 + P.stile, P.yB, L.x0 + P.stile, yF); line('EQUIP-DETAIL', L.x1 - P.stile, P.yB, L.x1 - P.stile, yF);    // stile / lite breaks
  circ('EQUIP-DETAIL', L.px, yMid, 9.5);                                              // pivot
  circ('EQUIP-DETAIL', L.pxm, yF - 24.6, 9.525);                                      // pull grip
  line('EQUIP-DETAIL', L.pxm - 6.35, yF, L.pxm - 6.35, yF - 24.6); line('EQUIP-DETAIL', L.pxm + 6.35, yF, L.pxm + 6.35, yF - 24.6);
  const toMeet = L === LL ? 1 : -1, lo = Math.min(hinge + toMeet * 55, (L === LL ? L.x1 : L.x0) - toMeet * 22), hi = Math.max(hinge + toMeet * 55, (L === LL ? L.x1 : L.x0) - toMeet * 22);
  poly('EQUIP-DETAIL', [[lo, P.yB], [hi, P.yB], [hi, P.yB + 19], [lo, P.yB + 19]]);            // exit device on the back
  const cl = Math.min(hinge + toMeet * 85, hinge + toMeet * 355), ch = Math.max(hinge + toMeet * 85, hinge + toMeet * 355);
  poly('EQUIP-HIDDEN', [[cl, P.yB], [ch, P.yB], [ch, P.yB + 20], [cl, P.yB + 20]]);            // closer above the plan cut
  // 90 degree swing: arc of the free edge, and the open leaf
  const r = Math.abs((L === LL ? L.x1 : L.x0) - L.px);
  if (L === LL) { arc('EQUIP-SWING', L.px, yMid, r, 270, 360); poly('EQUIP-SWING', [[L.px - P.T / 2, P.yB], [L.px + P.T / 2, P.yB], [L.px + P.T / 2, yMid - r], [L.px - P.T / 2, yMid - r]]); }
  else { arc('EQUIP-SWING', L.px, yMid, r, 180, 270); poly('EQUIP-SWING', [[L.px - P.T / 2, P.yB], [L.px + P.T / 2, P.yB], [L.px + P.T / 2, yMid - r], [L.px - P.T / 2, yMid - r]]); }
}
line('EQUIP-CENTER', 0, -P.D - 40, 0, 40);
// meeting stile pile strips
for (const ly of [14, 31]) { poly('EQUIP-DETAIL', [[-P.gapM / 2 - 3, P.yB - ly - 2.2], [P.gapM / 2 + 3, P.yB - ly - 2.2], [P.gapM / 2 + 3, P.yB - ly + 2.2], [-P.gapM / 2 - 3, P.yB - ly + 2.2]]); }

// clean swing boxes: from the open free edge to the closed front face
const swingBoxes = [LL, LR].map((L) => { const r = Math.abs((L === LL ? L.x1 : L.x0) - L.px), yMin = yMid - r - 3; return { name: 'door swing', x: R(L.x0), y: R(yMin), z: 0, w: R(leafW), d: R(yF - yMin), h: 80 }; });
const clearances = [...swingBoxes, { name: 'push side landing, 48 in.', x: R(-half), y: 0, z: 0, w: P.W, d: 1219.2, h: 80 }];

// ---------------------------------------------------------------------------------------------------- merge and check
let nV = 0, nF = 0;
const positions = [], indices = [], meta = [];
for (const p of parts) {
  const o = positions.length / 3;
  for (const v of p.V) positions.push(R(v[0]), R(v[1]), R(v[2]));
  const f0 = indices.length / 3;
  for (const f of p.F) indices.push(f[0] + o, f[1] + o, f[2] + o);
  meta.push({ name: p.name, color: p.color, f0, f1: indices.length / 3, volume: vol(p.V, p.F) });
}
// bounding box
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], positions[i + k]); mx[k] = Math.max(mx[k], positions[i + k]); }

const oneLeaf = R((jin - P.fin) - (-jin + P.gapJ + P.T));          // open leaf face to the opposite stop
const both = R(2 * (jin - P.gapJ - P.T));
const item = {
  format: 'cadcraft-library-item',
  format_version: 1,
  name: 'Generic aluminum storefront door pair, 6 ft',
  kind: 'equipment',
  category: 'other/other',
  description: 'Pair of glazed aluminum storefront doors in a 2 x 4 in. frame: 5 in. stiles, 5-1/2 in. top rails, 9-1/2 in. bottom rails, snap-in glazing stops and gaskets, ladder pulls on the front, exit devices with vertical rods and overhead closers on the back, offset pivots, meeting-stile weatherstrip, ADA saddle threshold, 90 degree swings.',
  maker: '',
  model: '',
  ifc: { class: 'IfcFurnishingElement', predefined: 'NOTDEFINED' },
  plan: {
    layers: [{ name: 'EQUIP', color: 7 }, { name: 'EQUIP-DETAIL', color: 8 }, { name: 'EQUIP-HIDDEN', color: 9 }, { name: 'EQUIP-CENTER', color: 1 }, { name: 'EQUIP-SWING', color: 8 }],
    entities: E,
  },
  body: { type: 'mesh', positions, indices },
  clearances,
  params: {
    width: P.W, depth: P.D, height: P.H,
    remarks: 'Generic representative geometry; not manufacturer-verified. Generic size; check the chosen unit\'s spec sheet. Hardware is drawn low-profile so it stays inside the frame depth. Clear opening with one leaf open 90 degrees: about ' + oneLeaf + ' mm between the open leaf and the opposite stop; with both leaves open: about ' + both + ' mm.',
  },
  source_attrs: {},
};

const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const outDir = arg('--out') || path.join(HERE, '..', 'seed', 'crafted');
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, 'generic-aluminum-storefront-door-pair-6-ft.item.json');
fs.writeFileSync(file, JSON.stringify(item));
if (arg('--parts')) fs.writeFileSync(arg('--parts'), JSON.stringify({ parts: meta, positions, indices }));
console.log(JSON.stringify({ file, parts: parts.length, vertices: positions.length / 3, triangles: indices.length / 3, bbox: [mn, mx], oneLeaf, both, bytes: fs.statSync(file).size }));
