/* SPDX-License-Identifier: Apache-2.0 */
/**
 * transform-fit.js — least-squares transformations from source to target plan coordinates (s-3133). No DOM, no strings.
 * Tested by bin/test-civilcraft-transform.mjs. A calculation aid: a transformation that matters is checked by a surveyor.
 *
 *   readPairs(text, pointAt) → { pairs: [{ line, s: {x,y}, d: {x,y} }], bad: [line numbers] }
 *       one pair a line, easting then northing, separated by spaces, tabs, commas or semicolons:
 *       "101 201" (two point numbers) · "101 5000 3000" (a point number and its target) · "10 20 5000 3000" (all four);
 *       pointAt(name) → { x, y } | null. Empty lines and lines starting with # are skipped.
 *   fitTransform(pairs, { method, unit }) → { method, unknowns, redundancy, residuals: [{ dx, dy, d }] (target − fitted),
 *       rms, sigma0 (null without redundancy), params, apply({x,y}) → {x,y} } | { error: 'few' | 'singular' }
 *       method 'helmert' (shift, turn, one scale; `unit` holds the scale at 1) | 'affine' (6) | 'poly2' (12) | 'poly3' (20)
 *       params: helmert { scale, rotation (rad, counter-clockwise), tx, ty }: E' = tx + k(cos·E − sin·N), N' = ty + k(sin·E + cos·N)
 *               affine  { tx, a, c, ty, b, d }: E' = tx + a·E + c·N, N' = ty + b·E + d·N
 *               poly    { e0, n0 (source centroid), e1, n1 (target centroid), terms: [[i,j]], ce: [], cn: [] }:
 *                       E' = e1 + Σ ce·(E−e0)^i·(N−n0)^j, and N' the same with cn
 *
 * Summed about the centroids, so survey coordinates in the millions keep their precision.
 */

export const METHODS = ['helmert', 'affine', 'poly2', 'poly3'];
const DEGREE = { affine: 1, poly2: 2, poly3: 3 };
export const MAX_PAIRS = 2000;

export function readPairs(text, pointAt) {
  const pairs = [], bad = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const s = raw.trim();
    if (!s || s.startsWith('#') || pairs.length >= MAX_PAIRS) return;
    const w = s.split(/[\s,;]+/).filter(Boolean);
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
    const xy = (x, y) => (num(x) === null || num(y) === null ? null : { x: num(x), y: num(y) });
    let src = null, dst = null;
    if (w.length === 2) { src = pointAt(w[0]); dst = pointAt(w[1]); } else if (w.length === 3) { src = pointAt(w[0]); dst = xy(w[1], w[2]); } else if (w.length === 4) { src = xy(w[0], w[1]); dst = xy(w[2], w[3]); }
    if (src && dst) pairs.push({ line: i + 1, s: { x: src.x, y: src.y }, d: { x: dst.x, y: dst.y } }); else bad.push(i + 1);
  });
  return { pairs, bad };
}

/** Solve M x = r for each r of `rhs` (small, symmetric); null when M is (numerically) singular. */
function solve(M, rhs) {
  const n = M.length, a = M.map((row, i) => [...row, ...rhs.map((r) => r[i])]);
  const tiny = 1e-10 * Math.max(...M.map((row, i) => Math.abs(row[i])), 1e-300);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (!(Math.abs(a[p][c]) > tiny)) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      if (f) for (let j = c; j < a[r].length; j++) a[r][j] -= f * a[c][j];
    }
  }
  return rhs.map((_, k) => a.map((row, i) => row[n + k] / row[i]));
}

export function fitTransform(pairs, { method = 'helmert', unit = false } = {}) {
  const n = pairs.length, deg = DEGREE[method];
  const terms = [];
  for (let t = 0; t <= (deg || 0); t++) for (let j = 0; j <= t; j++) terms.push([t - j, j]);
  const unknowns = method === 'helmert' ? (unit ? 3 : 4) : 2 * terms.length;
  if (!METHODS.includes(method) || n < Math.max(2, Math.ceil(unknowns / 2))) return { error: 'few' };
  const centre = (key) => {
    const o = pairs[0][key];
    let x = 0, y = 0;
    for (const p of pairs) { x += p[key].x - o.x; y += p[key].y - o.y; }
    return { x: o.x + x / n, y: o.y + y / n };
  };
  const s = centre('s'), d = centre('d');
  const spread = pairs.reduce((m, p) => m + (p.s.x - s.x) ** 2 + (p.s.y - s.y) ** 2, 0);
  if (!(spread > 0)) return { error: 'singular' };
  let apply, params;
  if (method === 'helmert') {
    let along = 0, across = 0;
    for (const p of pairs) {
      const x = p.s.x - s.x, y = p.s.y - s.y, X = p.d.x - d.x, Y = p.d.y - d.y;
      along += x * X + y * Y; across += x * Y - y * X;
    }
    const len = Math.hypot(along, across);
    if (!(len > 1e-12 * spread)) return { error: 'singular' };
    const k = unit ? 1 : len / spread, a = k * along / len, b = k * across / len;
    apply = (p) => ({ x: d.x + a * (p.x - s.x) - b * (p.y - s.y), y: d.y + b * (p.x - s.x) + a * (p.y - s.y) });
    params = { scale: k, rotation: Math.atan2(across, along), tx: d.x - (a * s.x - b * s.y), ty: d.y - (b * s.x + a * s.y) };
  } else {
    const L = Math.sqrt(spread / n);   // the unknowns are solved in coordinates near 1, so the cubic terms stay accurate
    const row = (p) => terms.map(([i, j]) => ((p.x - s.x) / L) ** i * ((p.y - s.y) / L) ** j);
    const N = terms.map(() => terms.map(() => 0)), ue = terms.map(() => 0), un = terms.map(() => 0);
    for (const p of pairs) {
      const r = row(p.s);
      for (let i = 0; i < r.length; i++) {
        for (let j = 0; j < r.length; j++) N[i][j] += r[i] * r[j];
        ue[i] += r[i] * (p.d.x - d.x); un[i] += r[i] * (p.d.y - d.y);
      }
    }
    const sol = solve(N, [ue, un]);
    if (!sol) return { error: 'singular' };
    const [qe, qn] = sol;
    apply = (p) => { const r = row(p); let x = d.x, y = d.y; for (let i = 0; i < r.length; i++) { x += qe[i] * r[i]; y += qn[i] * r[i]; } return { x, y }; };
    const real = (q) => q.map((v, k) => v / L ** (terms[k][0] + terms[k][1]));
    const ce = real(qe), cn = real(qn);
    if (method === 'affine') {
      const [e0, a, c] = ce, [f0, b, e] = cn;
      params = { tx: d.x + e0 - a * s.x - c * s.y, a, c, ty: d.y + f0 - b * s.x - e * s.y, b, d: e };
    } else params = { e0: s.x, n0: s.y, e1: d.x, n1: d.y, terms, ce, cn };
  }
  let vv = 0;
  const residuals = pairs.map((p) => {
    const q = apply(p.s), dx = p.d.x - q.x, dy = p.d.y - q.y;
    vv += dx * dx + dy * dy;
    return { dx, dy, d: Math.hypot(dx, dy) };
  });
  const redundancy = 2 * n - unknowns;
  return { method, unknowns, redundancy, residuals, rms: Math.sqrt(vv / n), sigma0: redundancy > 0 ? Math.sqrt(vv / redundancy) : null, params, apply };
}
