/* SPDX-License-Identifier: Apache-2.0 */
/**
 * indoor.js — indoor coverage by ray tracing on a 2-D floor plan with wall losses (0.12 EC.8).
 * Method (Rappaport, Wireless Communications, §4.5-4.7 and the image method of any ray-tracing text; wall-loss model after the multi-wall idea of
 * COST 231, Digital Mobile Radio Towards Future Generation Systems, §4.4 — the loss is a sum over the walls the ray crosses, the values are the person's own):
 *   - direct ray tx → rx; plus rays reflected once or twice (image method: mirror the transmitter in each wall line, the straight line image → rx must
 *     hit that wall segment, then the previous leg is built the same way);
 *   - each ray: free-space loss over its total length (20 log10(4π L/λ), or a path-loss exponent n: 20 log10(4π d0/λ) + 10 n log10(L/d0), d0 = 1 m),
 *     plus the loss of every wall it passes through (not the one it reflects from), plus a reflection loss per reflection (dB, typed), plus an optional
 *     angle factor 1/cos(incidence) on a wall loss (a slanting ray crosses more wall);
 *   - powers of rays add incoherently (the default; mean level) or as phasors (coherent: shows fading; a reflection also turns the phase by π).
 * Walls: { a:[x,y], b:[x,y], lossDb, reflectDb (default 6), name }. Metres, hertz, dBm. 2-D: floors and ceilings are not walls here; a vertical cut can be
 * traced by treating the floor as a wall line (used in the tests against the plane-earth two-ray formula).
 * Not here: diffraction around corners, 3-D multipath, frequency-dependent materials, furniture, people.
 */
import { C0 } from './cx.js';

const EPS = 1e-9;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Mirror point p in the infinite line through wall w. */
export function mirror(p, w) {
  const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], l2 = dx * dx + dy * dy;
  if (l2 < 1e-24) return p.slice();
  const t = ((p[0] - w.a[0]) * dx + (p[1] - w.a[1]) * dy) / l2, fx = w.a[0] + t * dx, fy = w.a[1] + t * dy;
  return [2 * fx - p[0], 2 * fy - p[1]];
}
/** Intersection of segment p→q with wall w: { t (along p→q), u (along the wall), point } or null (parallel or outside both). */
export function hit(p, q, w) {
  const rx = q[0] - p[0], ry = q[1] - p[1], sx = w.b[0] - w.a[0], sy = w.b[1] - w.a[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-14 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) || 1)) return null;
  const qpx = w.a[0] - p[0], qpy = w.a[1] - p[1], t = (qpx * sy - qpy * sx) / den, u = (qpx * ry - qpy * rx) / den;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { t, u, point: [p[0] + t * rx, p[1] + t * ry] };
}
/** Loss (dB) of the walls a straight leg p→q passes through, leaving out wall indices in `skip` and any hit within `tol` of the leg's ends. */
function legLoss(p, q, walls, skip, angle) {
  let loss = 0, n = 0; const len = dist(p, q);
  walls.forEach((w, i) => {
    if (skip.has(i)) return;
    const h = hit(p, q, w); if (!h) return;
    if (h.t * len < 1e-6 || (1 - h.t) * len < 1e-6) return;     // the leg starts or ends on this wall
    let l = w.lossDb || 0;
    if (angle) { const wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), c = Math.abs(((q[0] - p[0]) * (w.a[1] - w.b[1]) + (q[1] - p[1]) * (w.b[0] - w.a[0])) / (len * wl)); l = l / Math.max(0.2, c); }
    loss += l; n++;
  });
  return { loss, n };
}
/**
 * paths(tx, rx, walls, { maxOrder = 2, angle = false }) → [{ order, points[], length, wallLossDb, reflLossDb, crossings, delay (s) }]
 * points start at tx and end at rx (the reflection points between).
 */
export function paths(tx, rx, walls, { maxOrder = 2, angle = false } = {}) {
  const out = [];
  const d0 = legLoss(tx, rx, walls, new Set(), angle);
  out.push({ order: 0, points: [tx, rx], length: dist(tx, rx), wallLossDb: d0.loss, reflLossDb: 0, crossings: d0.n });
  const rec = (seq) => {
    // seq = walls in the order of the path from tx; images built from tx outward, solved from rx backward
    const imgs = [tx]; for (const wi of seq) imgs.push(mirror(imgs[imgs.length - 1], walls[wi]));
    let target = rx; const pts = [rx]; let ok = true;
    for (let k = seq.length - 1; k >= 0 && ok; k--) {
      const img = imgs[k + 1], h = hit(img, target, walls[seq[k]]);
      if (!h || h.t < EPS || h.t > 1 - EPS) { ok = false; break; }
      pts.push(h.point); target = h.point;
    }
    if (!ok) return;
    pts.push(tx); pts.reverse();
    // the image path must really leave the transmitter on the correct side: tx and the reflection must not be separated by the wall (checked by the legs below)
    let wl = 0, cr = 0, length = 0, refl = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const skip = new Set(); if (k > 0) skip.add(seq[k - 1]); if (k < seq.length) skip.add(seq[k]);
      const l = legLoss(pts[k], pts[k + 1], walls, skip, angle); wl += l.loss; cr += l.n; length += dist(pts[k], pts[k + 1]);
    }
    for (const wi of seq) refl += walls[wi].reflectDb === undefined ? 6 : walls[wi].reflectDb;
    // a leg of zero length (reflection point on the endpoint) is not a ray
    if (pts.some((p, k) => k && dist(p, pts[k - 1]) < 1e-9)) return;
    out.push({ order: seq.length, points: pts, length, wallLossDb: wl, reflLossDb: refl, crossings: cr });
  };
  const W = walls.length;
  if (maxOrder >= 1) for (let i = 0; i < W; i++) rec([i]);
  if (maxOrder >= 2) for (let i = 0; i < W; i++) for (let j = 0; j < W; j++) if (i !== j) rec([i, j]);
  for (const p of out) p.delay = p.length / C0;
  return out;
}
/** Path loss in dB of one ray's length: free space, or exponent n with a 1 m reference. */
export const spreadLossDb = (L, f, n = 2) => { const lam = C0 / f, l0 = 20 * Math.log10((4 * Math.PI * 1) / lam); return n === 2 ? 20 * Math.log10((4 * Math.PI * L) / lam) : l0 + 10 * n * Math.log10(Math.max(L, 1e-3) / 1); };
/**
 * received(tx, rx, walls, opts) → { prDbm, rays[{ ...path, lossDb, powerDbm }], rmsDelaySpread (s), strongest }.
 * opts: { ptDbm, gtDb, grDb, f, n (exponent), maxOrder, coherent, angle, floorDbm }.
 */
export function received(tx, rx, walls, o) {
  const { ptDbm = 20, gtDb = 0, grDb = 0, f, n = 2, maxOrder = 2, coherent = false, angle = false } = o;
  const ps = paths(tx, rx, walls, { maxOrder, angle }), lam = C0 / f, rays = [];
  let re = 0, im = 0, pw = 0;
  for (const p of ps) {
    const lossDb = spreadLossDb(Math.max(p.length, 1e-3), f, n) + p.wallLossDb + p.reflLossDb, pd = ptDbm + gtDb + grDb - lossDb, mw = 10 ** (pd / 10);
    rays.push({ ...p, lossDb, powerDbm: pd });
    pw += mw;
    const ph = (-2 * Math.PI * p.length) / lam + p.order * Math.PI, a = Math.sqrt(mw);
    re += a * Math.cos(ph); im += a * Math.sin(ph);
  }
  const mean = pw, power = coherent ? re * re + im * im : mean;
  const tot = rays.reduce((s, r) => s + 10 ** (r.powerDbm / 10), 0), t0 = Math.min(...rays.map((r) => r.delay));
  let m1 = 0, m2 = 0; for (const r of rays) { const w = 10 ** (r.powerDbm / 10) / tot, t = r.delay - t0; m1 += w * t; m2 += w * t * t; }
  rays.sort((a, b) => b.powerDbm - a.powerDbm);
  return { prDbm: 10 * Math.log10(Math.max(power, 1e-30)), rays, rmsDelaySpread: Math.sqrt(Math.max(0, m2 - m1 * m1)), strongest: rays[0] };
}
/**
 * coverage(txs, walls, { x0, y0, x1, y1, step, thresholdDbm, ...received options }) → { nx, ny, x[], y[], grid[iy][ix] (best server dBm), server[iy][ix], fractionAbove, minDbm, maxDbm }
 * txs = [{ x, y, ptDbm?, gtDb? }]. Receivers are on a regular grid at cell centres.
 */
export function coverage(txs, walls, o) {
  const { x0, y0, x1, y1, step = 1, thresholdDbm = -80 } = o, nx = Math.max(1, Math.round((x1 - x0) / step)), ny = Math.max(1, Math.round((y1 - y0) / step));
  if (nx * ny > 40000) throw new Error('tooManyCells');
  const x = Array.from({ length: nx }, (_, i) => x0 + (i + 0.5) * ((x1 - x0) / nx)), y = Array.from({ length: ny }, (_, j) => y0 + (j + 0.5) * ((y1 - y0) / ny));
  const grid = [], server = []; let above = 0, mn = Infinity, mx = -Infinity;
  for (let j = 0; j < ny; j++) {
    const row = [], srow = [];
    for (let i = 0; i < nx; i++) {
      let best = -Infinity, bi = -1;
      txs.forEach((t, k) => { const r = received([t.x, t.y], [x[i], y[j]], walls, { ...o, ptDbm: t.ptDbm ?? o.ptDbm, gtDb: t.gtDb ?? o.gtDb }); if (r.prDbm > best) { best = r.prDbm; bi = k; } });
      row.push(best); srow.push(bi); if (best >= thresholdDbm) above++; mn = Math.min(mn, best); mx = Math.max(mx, best);
    }
    grid.push(row); server.push(srow);
  }
  return { nx, ny, x, y, grid, server, fractionAbove: above / (nx * ny), minDbm: mn, maxDbm: mx, thresholdDbm };
}
/** A small made-up apartment (metres) for the panel's example: outer walls, two interior walls with door gaps. Not a real building. */
export const EXAMPLE_PLAN = {
  bounds: [0, 0, 12, 8],
  walls: [
    { a: [0, 0], b: [12, 0], lossDb: 12, name: 'outer' }, { a: [12, 0], b: [12, 8], lossDb: 12, name: 'outer' }, { a: [12, 8], b: [0, 8], lossDb: 12, name: 'outer' }, { a: [0, 8], b: [0, 0], lossDb: 12, name: 'outer' },
    { a: [4, 0], b: [4, 3], lossDb: 6, name: 'inner' }, { a: [4, 5], b: [4, 8], lossDb: 6, name: 'inner' },
    { a: [8, 0], b: [8, 2.5], lossDb: 6, name: 'inner' }, { a: [8, 4.5], b: [8, 8], lossDb: 6, name: 'inner' },
  ],
  tx: [{ x: 2, y: 4 }],
};
