#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * crafted-wingback.mjs: the detailed "Generic accent armchair, wingback" (library id 1605), built from our own code.
 *
 *   node tools/library/detail/crafted-wingback.mjs [--out <file>] [--parts <parts.json>] [--check]
 *
 * Default output: tools/library/seed/crafted/generic-accent-armchair-wingback.item.json
 * --parts writes a sidecar {name, tri0, tri1} list (for the local preview renderer; not part of the item).
 *
 * Units mm, z up, plan front at -Y, back at y = 0, x centred. Every part is a closed, welded, outward-facing
 * solid made by lofting rings (rounded profiles, swept sections, revolves, tubes). No booleans, no imports.
 * Generic representative geometry; not manufacturer-verified.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const args = process.argv.slice(2);
const argv = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const OUT = path.resolve(argv('--out') || path.join(REPO, 'tools/library/seed/crafted/generic-accent-armchair-wingback.item.json'));

/* ---------------------------------------------------------------- parameters (mm) */
const P = {
  W: 863.6, D: 863.6, H: 1117.6,
  // frame and seat
  legH: 150, apronTop: 360, apronHW: 420, apronFront: -815, apronBack: -125, apronR: 70,
  seatBack: -306, seatFront: -826, seatHW: 274, seatZ0: 362, seatZ1: 470, seatCrown: 14, seatEdgeR: 24,
  // arms
  armBottom: 150, armTop: 640, armXc: 356.8, armHW: 70, armRollBulge: 0.0714, armBack: -150, armFront: -849.6, armDome: 14, armEdgeR: 22,
  // back and wings
  backBottom: 330, backArch: 860, archExp: 2.2, wingF: 330, wingExp: 2.6, wingW: 378, backRake: 100, backTop0: 192, backTopT: 110, topRound: 55,
  weltR: 5.5,
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const interpKnots = (kn, x) => { // cosine interpolation between knots [[x,y]...]
  if (x <= kn[0][0]) return kn[0][1];
  for (let i = 1; i < kn.length; i++) if (x <= kn[i][0]) return lerp(kn[i - 1][1], kn[i][1], smooth((x - kn[i - 1][0]) / (kn[i][0] - kn[i - 1][0])));
  return kn[kn.length - 1][1];
};

/* ---------------------------------------------------------------- vector helpers */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/* ---------------------------------------------------------------- parts */
class Part {
  constructor(name, group) { this.name = name; this.group = group; this.V = []; this.side = []; this.caps = []; }
  add(p) { this.V.push(p); return this.V.length - 1; }
}

/** Loft rings (arrays of [x,y,z], same length) into a closed-around-the-ring surface; caps are flat fans. */
function loft(p, rings, o = {}) {
  const idx = rings.map((r) => r.map((pt) => p.add(pt)));
  const n = rings[0].length, m = o.closeLoop ? rings.length : rings.length - 1;
  for (let i = 0; i < m; i++) {
    const a = idx[i], b = idx[(i + 1) % rings.length];
    for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; p.side.push([a[j], a[j1], b[j1]], [a[j], b[j1], b[j]]); }
  }
  const cap = (ri) => {
    const r = rings[ri], c = r.reduce((s, q) => add(s, q), [0, 0, 0]);
    const ci = p.add(mul(c, 1 / r.length)), t = [];
    for (let j = 0; j < n; j++) t.push([ci, idx[ri][j], idx[ri][(j + 1) % n]]);
    p.caps.push(t);
  };
  if (o.cap0) cap(0);
  if (o.cap1) cap(rings.length - 1);
}

/** Weld, drop degenerate triangles, orient caps and the whole solid outward, report the unmatched edges. */
function finalize(p) {
  const key = new Map(), V = [], map = [];
  for (const v of p.V) {
    const k = Math.round(v[0] * 20) + ',' + Math.round(v[1] * 20) + ',' + Math.round(v[2] * 20);
    let j = key.get(k);
    if (j === undefined) { j = V.length; V.push(v); key.set(k, j); }
    map.push(j);
  }
  const clean = (tris) => tris.map((t) => t.map((i) => map[i])).filter((t) => t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]);
  const unmatched = (tris) => {
    const c = new Map(), e = (a, b) => a * 4194304 + b;
    for (const t of tris) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; c.set(e(a, b), (c.get(e(a, b)) || 0) + 1); }
    let bad = 0;
    for (const [k, v] of c) { const a = Math.floor(k / 4194304), b = k % 4194304; if (v !== 1 || c.get(e(b, a)) !== 1) bad++; }
    return bad;
  };
  let F = clean(p.side);
  for (const cap of p.caps) {
    const c = clean(cap), f = c.map((t) => [t[0], t[2], t[1]]);
    F = F.concat(unmatched(F.concat(c)) <= unmatched(F.concat(f)) ? c : f);
  }
  let vol = 0;
  for (const t of F) vol += dot(V[t[0]], cross(V[t[1]], V[t[2]])) / 6;
  if (vol < 0) F = F.map((t) => [t[0], t[2], t[1]]);
  if (process.env.DBG === p.name) { const c = new Map(); for (const t of F) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; c.set(a + '_' + b, (c.get(a + '_' + b) || 0) + 1); } for (const [k, n] of c) { const [a, b] = k.split('_').map(Number); if (n > 1 || !c.has(b + '_' + a)) console.log('open edge', V[a].map((x) => Math.round(x)), V[b].map((x) => Math.round(x))); } }
  return { name: p.name, group: p.group, V, F, bad: unmatched(F), volume: Math.abs(vol) };
}

function mirrorX(p, name) {
  const q = new Part(name, p.group);
  q.V = p.V.map((v) => [-v[0], v[1], v[2]]);
  q.side = p.side.map((t) => [t[0], t[2], t[1]]);
  q.caps = p.caps.map((c) => c.map((t) => [t[0], t[2], t[1]]));
  return q;
}

/* ---------------------------------------------------------------- ring generators */
/** Rounded rectangle in the xy plane (CCW), one radius per corner [BR, TR, TL, BL] (as seen from +z). */
function rrectXZ(cx, cz, hw, hh, radii, nc) {
  // in the (x,z) plane: corners BR, TR, TL, BL, nc points per corner arc (inclusive of both ends)
  const [rbr, rtr, rtl, rbl] = radii;
  const c = [[cx + hw - rbr, cz - hh + rbr, rbr, -90], [cx + hw - rtr, cz + hh - rtr, rtr, 0], [cx - hw + rtl, cz + hh - rtl, rtl, 90], [cx - hw + rbl, cz - hh + rbl, rbl, 180]];
  const pts = [];
  for (const [ax, az, r, a0] of c) for (let i = 0; i < nc; i++) { const a = (a0 + 90 * i / (nc - 1)) * Math.PI / 180; pts.push([ax + r * Math.cos(a), az + r * Math.sin(a)]); }
  return pts;
}
/** Rounded rectangle in plan (x,y), CCW, equal radius. */
function rrectXY(cx, cy, hw, hd, r, nc) {
  r = Math.max(0.01, Math.min(r, hw, hd));
  return rrectXZ(cx, cy, hw, hd, [r, r, r, r], nc);
}
/** Super-ellipse in plan, n points. */
function superXY(cx, cy, a, b, expo, n) {
  const pts = [], e = 2 / expo;
  for (let i = 0; i < n; i++) {
    const t = 2 * Math.PI * i / n, c = Math.cos(t), s = Math.sin(t);
    pts.push([cx + a * Math.sign(c) * Math.pow(Math.abs(c), e), cy + b * Math.sign(s) * Math.pow(Math.abs(s), e)]);
  }
  return pts;
}

/** Quarter-round steps: returns [{z, inset}] for a fillet of radius r, bottom (up=true) or top. */
const fillet = (r, steps, bottom) => {
  const o = [];
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 * i / steps;
    o.push(bottom ? { dz: r * (1 - Math.cos(a)), inset: r * (1 - Math.sin(a)) } : { dz: -r * (1 - Math.cos(a)), inset: r * (1 - Math.sin(a)) });
  }
  return o;
};

/** A padded slab: plan ring function gen(inset) -> [[x,y]], flat or crowned top, filleted edges. */
function padSlab(p, gen, z0, z1, rb, rt, o = {}) {
  const rings = [];
  const fb = fillet(rb, o.fs || 6, true), ft = fillet(rt, o.fs || 6, false).reverse();
  for (const f of fb) rings.push(gen(f.inset).map(([x, y]) => [x, y, z0 + f.dz]));
  for (const f of ft) rings.push(gen(f.inset).map(([x, y]) => [x, y, z1 + f.dz]));
  const crown = o.crown || 0;
  if (crown) {
    const base = gen(rt), c0 = base.reduce((s, q) => [s[0] + q[0] / base.length, s[1] + q[1] / base.length], [0, 0]);
    // concentric rings toward the centre, z rises with a smooth crown
    const k = o.topRings || 8;
    for (let i = 1; i <= k; i++) {
      const s = 1 - i / k;
      rings.push(base.map(([x, y]) => [c0[0] + (x - c0[0]) * s, c0[1] + (y - c0[1]) * s, z1 + crown * (1 - s * s)]));
    }
    // crowned top: rings above were generated after the fillet's last ring (inset rt, z = z1)
  }
  loft(p, rings, { cap0: true, cap1: !crown });
}

/** Revolve a (z, r) control polyline (Catmull-Rom smoothed) about the vertical axis at (cx,cy). */
function revolve(p, ctrl, cx, cy, seg, per = 4, sharp = []) {
  const prof = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      prof.push([f(p0[0], p1[0], p2[0], p3[0]), Math.max(0.05, f(p0[1], p1[1], p2[1], p3[1]))]);
    }
  }
  prof.push(ctrl[ctrl.length - 1].slice());
  const rings = prof.map(([z, r]) => { const o = []; for (let j = 0; j < seg; j++) { const a = 2 * Math.PI * j / seg; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]); } return o; });
  loft(p, rings, { cap0: true, cap1: true });
}

/** A tube of radius r along a path (array of [x,y,z]); closed paths join up. ref = fixed reference for closed paths. */
function tube(p, path, r, seg, closed, ref = [0, 0, 1]) {
  const n = path.length, T = [];
  for (let i = 0; i < n; i++) {
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    T.push(norm(sub(b, a)));
  }
  const rings = [];
  let N = null;
  for (let i = 0; i < n; i++) {
    if (closed) N = norm(cross(ref, T[i]));
    else if (!N) { const r0 = Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; N = norm(cross(r0, T[0])); }
    else { N = sub(N, mul(T[i], dot(N, T[i]))); N = norm(N); }
    const B = cross(T[i], N), ring = [];
    for (let j = 0; j < seg; j++) { const a = 2 * Math.PI * j / seg; ring.push(add(path[i], add(mul(N, r * Math.cos(a)), mul(B, r * Math.sin(a))))); }
    rings.push(ring);
  }
  loft(p, rings, { closeLoop: closed, cap0: !closed, cap1: !closed });
}

/* ---------------------------------------------------------------- build */
const parts = [];
const keep = (p) => { parts.push(p); return p; };
const info = {};

/* legs: turned front legs with foot cup and ball caster; sabre back legs with foot ferrule */
const legX = 352, legYF = -776, legYB = -165;
const frontLegCtrl = [[172, 24], [152, 24], [150, 28.5], [146, 29.5], [141, 26], [136, 21.5], [124, 19.5], [104, 18.5], [92, 22.5], [84, 25], [76, 22], [64, 17], [52, 14], [46, 14.5]];
const backLegCtrl = [[172, 22], [152, 22], [100, 19], [50, 15.5], [22, 13.5]];
for (const sx of [-1, 1]) {
  const tag = sx < 0 ? 'left' : 'right';
  let p = keep(new Part(`front leg ${tag}`, 'leg')); revolve(p, frontLegCtrl, sx * legX, legYF, 32, 3);
  p = keep(new Part(`front foot cup ${tag}`, 'metal')); revolve(p, [[46, 17], [44.5, 19.5], [42, 20], [38, 18.5], [33, 15], [30, 11]], sx * legX, legYF, 32, 3);
  p = keep(new Part(`front caster ball ${tag}`, 'metal'));
  { const c = []; for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 - Math.PI * i / 12; c.push([16 + 16 * Math.sin(a), 16 * Math.cos(a)]); } revolve(p, c.map(([z, r]) => [z, Math.max(r, 0.05)]), sx * legX, legYF, 28, 1); }
  // back leg: revolve then splay rearwards and outwards
  p = keep(new Part(`back leg ${tag}`, 'leg')); revolve(p, backLegCtrl, sx * legX, legYB, 28, 4);
  p.V = p.V.map(([x, y, z]) => { const s = Math.pow(1 - clamp(z / 172, 0, 1), 1.5); return [x + sx * 16 * s, y + 34 * s, z]; });
  p = keep(new Part(`back foot ferrule ${tag}`, 'metal'));
  revolve(p, [[24, 14.5], [22, 15.4], [16, 15.2], [8, 14], [3, 11.5], [0, 7]], sx * legX, legYB, 28, 3);
  p.V = p.V.map(([x, y, z]) => { const s = Math.pow(1 - clamp(z / 172, 0, 1), 1.5); return [x + sx * 16 * s, y + 34 * s, z]; });
}

/* base: upholstered apron with rounded edges, plan corners, bottom welt and top welt */
const apronGen = (inset) => rrectXY(0, (P.apronFront + P.apronBack) / 2, P.apronHW - inset, (P.apronBack - P.apronFront) / 2 - inset, P.apronR - inset, 12);
{
  const p = keep(new Part('base apron', 'fabric'));
  padSlab(p, apronGen, P.legH, P.apronTop, 14, 20, { fs: 6 });
  // welts run only where they show: the front between the arms, and the rear and its corners
  const showing = (q) => q[1] > -175 || (Math.abs(q[0]) < P.armXc - P.armHW - 4 && q[1] < -700);
  const densify = (pts) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 18)); for (let j = 0; j < k; j++) o.push([lerp(a[0], b[0], j / k), lerp(a[1], b[1], j / k), a[2]]); } return o; };
  const runs = (pts0) => {
    const pts = densify(pts0), n = pts.length, ok = pts.map(showing);
    const start = ok.findIndex((v, i) => !v && ok[(i + 1) % n] === true), out = [];
    let cur = [];
    for (let k = 1; k <= n; k++) { const i = (start + k) % n; if (ok[i]) cur.push(pts[i]); else if (cur.length) { out.push(cur); cur = []; } }
    if (cur.length) out.push(cur);
    return out;
  };
  const wl = [[P.legH + 14, 'base lower welt'], [P.apronTop - 22, 'base upper welt']];
  for (const [z, nm] of wl) {
    runs(apronGen(-1.5).map(([x, y]) => [x, y, z])).forEach((r, i) => tube(keep(new Part(`${nm} ${i + 1}`, 'welt')), r, P.weltR, 8, false));
  }
}

/* seat cushion with crown, rounded edges, top and bottom piping */
const seatCy = (P.seatFront + P.seatBack) / 2, seatHD = (P.seatBack - P.seatFront) / 2;
const seatGen = (inset) => superXY(0, seatCy, P.seatHW - inset, seatHD - inset, 5, 96);
{
  const p = keep(new Part('seat cushion', 'fabric'));
  padSlab(p, seatGen, P.seatZ0, P.seatZ1, P.seatEdgeR, P.seatEdgeR, { fs: 7, crown: P.seatCrown, topRings: 10 });
  const mid = fillet(P.seatEdgeR, 7, false).reverse()[3];
  const rt = seatGen(P.seatEdgeR * (1 - Math.sin(Math.PI / 4)) - 1.5).map(([x, y]) => [x, y, P.seatZ1 - P.seatEdgeR * (1 - Math.cos(Math.PI / 4))]);
  const rb = seatGen(P.seatEdgeR * (1 - Math.sin(Math.PI / 4)) - 1.5).map(([x, y]) => [x, y, P.seatZ0 + P.seatEdgeR * (1 - Math.cos(Math.PI / 4))]);
  void mid;
  tube(keep(new Part('seat top piping', 'welt')), rt, P.weltR, 8, true);
  tube(keep(new Part('seat bottom piping', 'welt')), rb, P.weltR, 8, true);
}

/* arms: swept rolled-arm section with a bulging roll, filleted front, domed fascia, scroll welt */
const armSection = (xc, zb, zt, inset, nc) => {
  const hw = P.armHW - inset, hh = (zt - zb) / 2 - inset, zc = (zb + zt) / 2;
  const rt = Math.max(1, P.armHW - inset - 0.5), rb = Math.max(1, 22 - inset);
  const pts = rrectXZ(xc, zc, hw, hh, [rb, rt, rt, rb], nc);
  return pts.map(([x, z]) => {
    const b = 1 + P.armRollBulge * Math.exp(-Math.pow((z - (zt - 80)) / 55, 2));
    return [xc + (x - xc) * b, z];
  });
};
const armCx = (y) => P.armXc - 8 * smooth((y - P.armBack) / (P.armFront - P.armBack) * -1 + 1); // placeholder, replaced below
function armXcAt(y) { const t = clamp((y - P.armBack) / (P.armFront - P.armBack), 0, 1); return P.armXc - 8 * (1 - smooth(t)); }
void armCx;
let armRight;
{
  const p = new Part('arm right', 'fabric');
  const rings = [];
  const nc = 12, yb = P.armBack, yf = P.armFront + P.armEdgeR; // yf: where the front fillet starts
  const n = 36, rr = P.armEdgeR;
  for (let i = 0; i <= 6; i++) { // rounded rear end: inset rr at the rear face, none at yb - rr
    const a = Math.PI / 2 * i / 6, d = rr * (1 - Math.sin(a)), y = yb - rr * (1 - Math.cos(a));
    rings.push(armSection(armXcAt(y), P.armBottom, P.armTop, d, nc).map(([x, z]) => [x, y, z]));
  }
  for (let i = 1; i <= n; i++) {
    const y = lerp(yb - rr, yf, i / n);
    rings.push(armSection(armXcAt(y), P.armBottom, P.armTop, 0, nc).map(([x, z]) => [x, y, z]));
  }
  const fs = 8;
  for (let i = 1; i <= fs; i++) {
    const a = Math.PI / 2 * i / fs, d = P.armEdgeR * (1 - Math.cos(a)), y = yf - P.armEdgeR * Math.sin(a);
    rings.push(armSection(armXcAt(y), P.armBottom, P.armTop, d, nc).map(([x, z]) => [x, y, z]));
  }
  const last = rings[rings.length - 1];
  const c = last.reduce((s, q) => [s[0] + q[0] / last.length, s[1] + q[2] / last.length], [0, 0]);
  const y0 = last[0][1];
  for (let i = 1; i <= 7; i++) {
    const s = 1 - i / 7;
    rings.push(last.map(([x, , z]) => [c[0] + (x - c[0]) * s, y0 - P.armDome * (1 - s * s), c[1] + (z - c[1]) * s]));
  }
  loft(p, rings, { cap0: true });
  armRight = p;
  info.armFascia = { y0, c, outline: last };
}
const armLeft = mirrorX(armRight, 'arm left');
armRight.name = 'arm right';
keep(armRight); keep(armLeft);
{ // scroll welts: a circle around the roll on each fascia
  const { y0, c, outline } = info.armFascia;
  const R = 56, zr = P.armTop - 78, nW = 72;
  const domeAt = (x, z) => { // scale of the ray hit on the outline
    let best = 1;
    const d = [x - c[0], z - c[1]], dl = Math.hypot(d[0], d[1]) || 1e-6;
    for (let i = 0; i < outline.length; i++) {
      const a = [outline[i][0] - c[0], outline[i][2] - c[1]], b = [outline[(i + 1) % outline.length][0] - c[0], outline[(i + 1) % outline.length][2] - c[1]];
      const e = [b[0] - a[0], b[1] - a[1]], det = d[0] * -e[1] + d[1] * e[0];
      if (Math.abs(det) < 1e-9) continue;
      const t = ((a[0]) * -e[1] + a[1] * e[0]) / det, u = (d[0] * a[1] - d[1] * a[0]) / det;
      if (t > 0 && u >= 0 && u <= 1) best = Math.min(best === 1 ? 1e9 : best, t);
    }
    return best === 1 ? 1 : Math.min(1, 1 / best);
  };
  for (const [armP, sx, tag] of [[armRight, 1, 'right'], [armLeft, -1, 'left']]) {
    const xcF = P.armXc;
    const path = [];
    for (let i = 0; i < nW; i++) {
      const a = 2 * Math.PI * i / nW, x = xcF + R * Math.cos(a), z = zr + R * Math.sin(a);
      const s = domeAt(x, z); // fraction of the way to the outline (0 centre, 1 edge)
      path.push([sx * x, y0 - P.armDome * (1 - s * s) + P.weltR * 0.5, z]);
    }
    void armP;
    tube(keep(new Part(`arm scroll welt ${tag}`, 'welt')), path, P.weltR * 0.9, 8, true, [0, 1, 0]);
  }
}

/* back and wings: horizontal slices of a crescent (rear face, inner face, wings that curve forward) */
const Zt = P.H, Wmax = P.wingW;
const Wz = (z) => (z <= P.backArch ? Wmax : Wmax * Math.sqrt(Math.max(0, 1 - Math.pow((z - P.backArch) / (Zt - P.backArch), P.archExp))));
const rearZ = (z) => -Math.max(0, P.backRake * (1 - (z - 460) / (Zt - P.topRound - 460)));
const thickZ = (z) => (z < 460 ? P.backTop0 + (460 - z) * 0.12 : lerp(P.backTop0, P.backTopT, clamp((z - 460) / (Zt - 460), 0, 1)));
const wingKn = [[330, 30], [460, 40], [560, 80], [640, 200], [720, 280], [880, 285], [960, 250], [1030, 170], [1080, 90], [Zt, 0]];
const Fz = (z) => (30 + (P.wingF - 30) * smooth((z - 540) / 200)) * (1 - smooth((z - 900) / (Zt - 900)));
const fTop = (z) => { const d = (z - (Zt - P.topRound)) / P.topRound; return d <= 0 ? 1 : Math.sqrt(Math.max(0, 1 - d * d)); };
const M = 44;
function backRing(z, W) {
  const yr = rearZ(z), T = thickZ(z) * fTop(z), F = Fz(z), yc = yr - thickZ(z) / 2 - 0; // centre line sits half a thickness in front of the rear face
  const out = [], inn = [];
  for (let j = 0; j <= M; j++) {
    const th = -Math.PI / 2 + Math.PI * j / M, u = Math.sin(th);
    const x = W * u, y = yc - F * Math.pow(Math.abs(u), P.wingExp);
    const nx = P.wingExp * F * Math.pow(Math.abs(u), P.wingExp - 1) * Math.sign(u), ny = W, nl = Math.hypot(nx, ny) || 1;
    const e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 14)));
    const t = T * (1 - 0.38 * u * u) * e;
    out.push([x + (nx / nl) * t / 2, y + (ny / nl) * t / 2, z]);
    inn.push([x - (nx / nl) * t / 2, y - (ny / nl) * t / 2 + 0, z]);
  }
  return { ring: out.concat(inn.slice(1, M).reverse()), inn, out };
}
let backSlices = [];
{
  const zs = [];
  const nLow = 22;
  for (let i = 0; i < nLow; i++) zs.push({ z: lerp(P.backBottom, P.backArch, i / nLow), W: Wmax });
  const K = 30;
  for (let k = 0; k <= K; k++) { const W = Wmax * Math.cos(Math.PI / 2 * k / K); zs.push({ z: P.backArch + (Zt - P.backArch) * Math.pow(Math.max(0, 1 - (W * W) / (Wmax * Wmax)), 1 / P.archExp), W }); }
  zs[zs.length - 1].z = Zt; zs[zs.length - 1].W = 0;
  backSlices = zs.map((s) => ({ ...s, ...backRing(s.z, s.W) }));
  const p = keep(new Part('back with wings', 'fabric'));
  loft(p, backSlices.map((s) => s.ring), { cap0: true });
  // inner border seam welt along both wings and over the crest
  const jL = Math.round((Math.asin(-0.88) + Math.PI / 2) / Math.PI * M), jR = M - jL;
  const left = [], right = [];
  const lift = (q) => [q[0], q[1], q[2] - P.weltR * smooth((q[2] - (Zt - 60)) / 60)]; // keep the bead under the crest
  for (const s of backSlices) if (s.z >= 700) { left.push(lift(s.inn[jL])); right.push(lift(s.inn[jR])); }
  const path = left.concat(right.reverse().slice(1));
  // drop points closer than 3 mm
  const thin = [path[0]];
  for (const q of path) if (len(sub(q, thin[thin.length - 1])) > 6) thin.push(q);
  tube(keep(new Part('back border welt', 'welt')), thin, P.weltR, 8, false);
}

/* ---------------------------------------------------------------- finish */
const solids = parts.map(finalize);
const pos = [], idx = [], ranges = [];
for (const s of solids) {
  const base = pos.length / 3, t0 = idx.length / 3;
  for (const v of s.V) pos.push(Math.round(v[0] * 10) / 10, Math.round(v[1] * 10) / 10, Math.round(v[2] * 10) / 10);
  for (const t of s.F) idx.push(t[0] + base, t[1] + base, t[2] + base);
  ranges.push({ name: s.name, group: s.group, tri0: t0, tri1: idx.length / 3 });
}
const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], pos[i + k]); bb[k + 3] = Math.max(bb[k + 3], pos[i + k]); }

/* ---------------------------------------------------------------- plan: raster the footprint, trace it */
function planOutline() {
  const res = 0.5, ox = -P.W / 2 - 4, oy = -P.D - 4, gw = Math.ceil((P.W + 8) / res), gh = Math.ceil((P.D + 8) / res);
  const g = new Uint8Array(gw * gh);
  const px = (x) => (x - ox) / res, py = (y) => (y - oy) / res;
  for (let i = 0; i < idx.length; i += 3) {
    const a = [px(pos[idx[i] * 3]), py(pos[idx[i] * 3 + 1])], b = [px(pos[idx[i + 1] * 3]), py(pos[idx[i + 1] * 3 + 1])], c = [px(pos[idx[i + 2] * 3]), py(pos[idx[i + 2] * 3 + 1])];
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(gw - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(gh - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const l1 = ((b[1] - c[1]) * (qx - c[0]) + (c[0] - b[0]) * (qy - c[1])) / den, l2 = ((c[1] - a[1]) * (qx - c[0]) + (a[0] - c[0]) * (qy - c[1])) / den, l3 = 1 - l1 - l2;
      if (l1 >= -0.02 && l2 >= -0.02 && l3 >= -0.02) g[y * gw + x] = 1;
    }
  }
  const f = (x, y) => (x >= 0 && y >= 0 && x < gw && y < gh && g[y * gw + x] === 1);
  let sx = -1, sy = -1;
  outer: for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (f(x, y)) { sx = x; sy = y; break outer; }
  const pts = [];
  let cx = sx, cy = sy, d = 0;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  let guard = 0;
  do {
    const nx = cx + DX[d], ny = cy + DY[d];
    let FL, FR;
    if (d === 0) { FL = f(nx, ny - 1); FR = f(nx, ny); }
    else if (d === 1) { FL = f(nx, ny); FR = f(nx - 1, ny); }
    else if (d === 2) { FL = f(nx - 1, ny); FR = f(nx - 1, ny - 1); }
    else { FL = f(nx - 1, ny - 1); FR = f(nx, ny - 1); }
    let nd = d;
    if (FL) nd = (d + 3) % 4; else if (FR) nd = d; else nd = (d + 1) % 4;
    if (nd !== d) pts.push([nx, ny]);
    cx = nx; cy = ny; d = nd;
  } while (!(cx === sx && cy === sy && d === 0) && ++guard < 400000);
  let poly = pts.map(([x, y]) => [ox + x * res, oy + y * res]);
  poly = rdp(poly, 0.8);
  return poly;
}
function rdp(pts, eps) { // closed polygon: split at the two farthest apart points
  const n = pts.length;
  let a = 0, b = 0, best = -1;
  for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > best) { best = d; b = i; } }
  const run = (lo, hi) => { // indices on the loop, lo..hi inclusive (hi may wrap)
    const seg = []; for (let i = lo; ; i = (i + 1) % n) { seg.push(pts[i]); if (i === hi) break; }
    const rec = (s, e) => {
      let dm = 0, im = -1; const A = seg[s], B = seg[e], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1e-9;
      for (let i = s + 1; i < e; i++) { const d = Math.abs((B[0] - A[0]) * (A[1] - seg[i][1]) - (A[0] - seg[i][0]) * (B[1] - A[1])) / L; if (d > dm) { dm = d; im = i; } }
      if (dm > eps) return rec(s, im).slice(0, -1).concat(rec(im, e));
      return [A, B];
    };
    return rec(0, seg.length - 1);
  };
  return run(a, b).slice(0, -1).concat(run(b, a).slice(0, -1));
}
const r2 = (v) => Math.round(v * 100) / 100;
const layers = [{ name: 'EQUIP', color: 7 }, { name: 'EQUIP-DETAIL', color: 8 }, { name: 'EQUIP-HIDDEN', color: 8 }, { name: 'EQUIP-ABOVE', color: 8 }];
const ents = [];
const poly = (layer, pts, closed = true) => ents.push({ type: 'poly', layer, color: null, closed, pts: pts.map(([x, y]) => [r2(x), r2(y)]) });
const outline = planOutline();
poly('EQUIP', outline);
// arm roll lines and lower wall, front scroll circle
for (const sx of [1, -1]) {
  const pts = []; const n = 24;
  for (let i = 0; i <= n; i++) { const y = lerp(P.armBack, P.armFront + 10, i / n); pts.push([sx * (armXcAt(y) + P.armHW), y]); }
  for (let i = n; i >= 0; i--) { const y = lerp(P.armBack, P.armFront + 10, i / n); pts.push([sx * (armXcAt(y) - P.armHW), y]); }
  poly('EQUIP-DETAIL', pts);
  ents.push({ type: 'line', layer: 'EQUIP-DETAIL', color: null, x1: r2(sx * (armXcAt(-600))), y1: r2(P.armBack), x2: r2(sx * armXcAt(P.armFront)), y2: r2(P.armFront + 10) });
  // wing inner edge and wing front edge (plan, at wing height)
  const sl = backSlices.find((s) => s.z >= 800);
  const w = [];
  for (let j = 0; j <= M; j++) { const q = sl.inn[j]; if (sx * q[0] > 0 || j === Math.round(M / 2)) w.push([q[0], q[1]]); }
  void w;
}
{ // back: inner face line at wing height (z = 800) and rear face
  const sl = backSlices.reduce((a, s) => (Math.abs(s.z - 800) < Math.abs(a.z - 800) ? s : a));
  poly('EQUIP-ABOVE', sl.inn.map((q) => [q[0], q[1]]), false);
}
poly('EQUIP-DETAIL', seatGen(0).map(([x, y]) => [x, y]));
// legs seen from above (hidden)
for (const sx of [-1, 1]) {
  ents.push({ type: 'circle', layer: 'EQUIP-HIDDEN', color: null, x: sx * legX, y: legYF, r: 29.5 });
  ents.push({ type: 'circle', layer: 'EQUIP-HIDDEN', color: null, x: sx * (legX + 8), y: legYB + 18, r: 20 });
}

/* ---------------------------------------------------------------- the item */
const item = {
  format: 'cadcraft-library-item', format_version: 1,
  name: 'Generic accent armchair, wingback', kind: 'furniture', category: 'furniture/seating',
  description: 'Wingback armchair: high raked back with two forward-curving wings, rolled arms with scroll fronts, loose piped seat cushion, upholstered base on four turned legs (casters at the front).',
  maker: '', model: '',
  ifc: { class: 'IfcFurnishingElement', predefined: 'NOTDEFINED' },
  plan: { layers, entities: ents },
  body: { type: 'mesh', positions: pos, indices: idx },
  clearances: [],
  params: { width: P.W, depth: P.D, height: P.H, remarks: 'Generic size; check the chosen unit\'s spec sheet. Generic representative geometry; not manufacturer-verified.' },
  source_attrs: {},
};

if (argv('--parts')) fs.writeFileSync(argv('--parts'), JSON.stringify(ranges));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(item));

const L = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);
const v = L.validateItem(item, { partial: true });
const bad = solids.filter((s) => s.bad > 0);
console.log(JSON.stringify({
  out: OUT, bytes: fs.statSync(OUT).size, parts: solids.length, vertices: pos.length / 3, triangles: idx.length / 3,
  bbox: bb.map((x) => Math.round(x * 10) / 10), planEntities: ents.length, valid: v.ok, errors: v.errors || [],
  nonWatertight: bad.map((s) => `${s.name}:${s.bad}`),
}, null, 1));
if (args.includes('--check')) for (const s of solids) { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const q of s.V) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k]); } console.log(s.name.padEnd(26), String(s.F.length).padStart(6), 'bad', s.bad, b.map((x) => Math.round(x)).join(' ')); }
