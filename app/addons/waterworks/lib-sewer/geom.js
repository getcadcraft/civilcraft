/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geom.js — cross-sections of gravity sewers and storm drains, and Manning flow in them (WaterWorks sewer, WN.18). DOM-free, no imports.
 *
 *   section(shape, g1, g2, g3, g4) → { shape, closed, yFull, aFull, rFull, area(y), perim(y), top(y), ... }   lengths in project units (ft or m)
 *     CIRCULAR      g1 = diameter
 *     RECT_CLOSED   g1 = height, g2 = width
 *     RECT_OPEN     g1 = height (bank), g2 = width
 *     TRAPEZOIDAL   g1 = height (bank), g2 = bottom width, g3 and g4 = left and right side slopes (horizontal per vertical)
 *     TRIANGULAR    g1 = height (bank), g2 = top width at the bank
 *   A closed section is full at yFull (top width 0 there); an open one just keeps its bank height: depth above it is for the node to handle.
 *   manningQ(sec, y, S, n, units) = k/n · A · R^(2/3) · √S       k 1.486 (ft) or 1 (m)
 *   normalDepth(sec, Q, S, n, units) → depth | null (more than the section carries at its best depth)
 *   criticalDepth(sec, Q, units) → depth      A³/T = Q²/g
 *   fullFlow(sec, S, n, units) → { Q, V }     the flow with the section full to yFull
 */
export const K_MANNING = { ft: 1.486, m: 1 };
export const GRAVITY = { ft: 32.174, m: 9.80665 };
export const SHAPES = ['CIRCULAR', 'RECT_CLOSED', 'RECT_OPEN', 'TRAPEZOIDAL', 'TRIANGULAR'];

export function section(shape, g1, g2 = 0, g3 = 0, g4 = 0) {
  const s = String(shape || 'CIRCULAR').toUpperCase();
  let sec;
  if (s === 'CIRCULAR') {
    const D = g1;
    const th = (y) => 2 * Math.acos(Math.max(-1, Math.min(1, 1 - (2 * Math.max(0, Math.min(D, y))) / D)));
    sec = {
      closed: true, yFull: D,
      area: (y) => { const t = th(y); return (D * D / 8) * (t - Math.sin(t)); },
      perim: (y) => (D * th(y)) / 2,
      top: (y) => D * Math.sin(th(y) / 2),
    };
  } else if (s === 'RECT_CLOSED' || s === 'RECT_OPEN') {
    const H = g1, W = g2, closed = s === 'RECT_CLOSED';
    sec = {
      closed, yFull: H,
      area: (y) => W * Math.max(0, Math.min(H, y)),
      perim: (y) => { const yy = Math.max(0, Math.min(H, y)); return yy <= 0 ? 0 : W + 2 * yy; },
      top: (y) => (closed && y >= H ? 0 : W),
    };
  } else if (s === 'TRAPEZOIDAL') {
    const H = g1, b = g2, z1 = g3, z2 = g4, w = Math.sqrt(1 + z1 * z1) + Math.sqrt(1 + z2 * z2);
    sec = {
      closed: false, yFull: H,
      area: (y) => { const yy = Math.max(0, Math.min(H, y)); return (b + ((z1 + z2) / 2) * yy) * yy; },
      perim: (y) => { const yy = Math.max(0, Math.min(H, y)); return yy <= 0 ? 0 : b + w * yy; },
      top: (y) => b + (z1 + z2) * Math.max(0, Math.min(H, y)),
    };
  } else if (s === 'TRIANGULAR') {
    const H = g1, T = g2, z = T / (2 * H), w = 2 * Math.sqrt(1 + z * z);
    sec = {
      closed: false, yFull: H,
      area: (y) => { const yy = Math.max(0, Math.min(H, y)); return z * yy * yy; },
      perim: (y) => w * Math.max(0, Math.min(H, y)),
      top: (y) => 2 * z * Math.max(0, Math.min(H, y)),
    };
  } else throw new Error('shape ' + shape);
  sec.shape = s; sec.g = [g1, g2, g3, g4];
  sec.aFull = sec.area(sec.yFull);
  sec.pFull = sec.perim(sec.yFull);
  sec.rFull = sec.pFull > 0 ? sec.aFull / sec.pFull : 0;
  sec.hyd = (y) => { const p = sec.perim(y); return p > 0 ? sec.area(y) / p : 0; };
  return sec;
}

export function manningQ(sec, y, S, n, units = 'ft') {
  if (!(y > 0) || !(S > 0) || !(n > 0)) return 0;
  const A = sec.area(y), R = sec.hyd(y);
  return (K_MANNING[units] / n) * A * Math.pow(R, 2 / 3) * Math.sqrt(S);
}
export function fullFlow(sec, S, n, units = 'ft') {
  if (!(S > 0) || !(n > 0)) return { Q: 0, V: 0 };
  const Q = (K_MANNING[units] / n) * sec.aFull * Math.pow(sec.rFull, 2 / 3) * Math.sqrt(S);
  return { Q, V: sec.aFull > 0 ? Q / sec.aFull : 0 };
}
/** The depth where flow is greatest (a closed section carries a little more than full flow just below the crown). */
export function bestDepth(sec, S = 1, n = 1, units = 'ft') {
  let best = 0, yb = sec.yFull;
  for (let k = 1; k <= 200; k++) { const y = (sec.yFull * k) / 200, q = manningQ(sec, y, S, n, units); if (q > best * (1 + 1e-12)) { best = q; yb = y; } }
  return { y: yb, Q: best };
}
export function normalDepth(sec, Q, S, n, units = 'ft') {
  if (!(Q > 0)) return 0;
  if (!(S > 0)) return null;
  const b = sec.closed ? bestDepth(sec, S, n, units) : { y: sec.yFull, Q: manningQ(sec, sec.yFull, S, n, units) };
  if (Q > b.Q) return null;
  let lo = 0, hi = b.y;
  for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (manningQ(sec, m, S, n, units) < Q) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
export function criticalDepth(sec, Q, units = 'ft') {
  if (!(Q > 0)) return 0;
  const g = GRAVITY[units], target = (Q * Q) / g;
  const f = (y) => { const T = sec.top(y); return T > 0 ? Math.pow(sec.area(y), 3) / T : Infinity; };
  let hi = sec.yFull * (sec.closed ? 0.999 : 1);
  if (f(hi) < target) return sec.yFull;
  let lo = 0;
  for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (f(m) < target) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
