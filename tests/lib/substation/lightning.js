/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lightning.js — lightning protection of a structure: the rolling sphere over a 3-D model, the protection angle, the mesh, the down
 * conductors and the separation distance (IEC 62305-3 and 62305-1; 0.12 EC.13). DOM-free, 64-bit, metres, z up, z = 0 is the ground.
 * An aid, not a certificate: it finds where the sphere can touch the structure, it does not design a protection system. The standards were
 * NOT read themselves: class values and tables are those printed in the DEHN Lightning Protection Guide (see standards.js, which also lists
 * what was not found and how the engine treats it).
 *
 * Rolling sphere (the method, IEC 62305-1 annex A / 62305-3 5.2.2): a sphere of radius r rolls over the structure and the air-termination
 * system. The volume is protected when the sphere only ever touches the terminations (or the ground), never the structure. This file rolls
 * the sphere on a grid of step h: obstacles = structure surface + terminations + ground; the centres the sphere may reach are those at
 * distance >= r from every obstacle and connected to the sky; a structure sample point is EXPOSED when some reachable centre touches it
 * while staying clear of every termination. The answer is exact up to about one grid step (stated in every result as `h`).
 */
import { CLASSES, ANGLE_TABLE, KC_SIMPLE, KM, sphereRadiusFromCurrent } from './standards.js';

const fin = (v) => Number.isFinite(v);
export const classOf = (id) => CLASSES[id] || null;

/** Penetration depth of the sphere between two terminations d apart: p = r - sqrt(r^2 - (d/2)^2) (IEC 62305-3, DEHN p.66). null when d/2 > r. */
export function penetration(r, d) { const x = d / 2; return x > r ? null : r - Math.sqrt(r * r - x * x); }
/** Height at which a sphere of radius r, held by a rod of height H over a plane it touches, still lies this far from the rod: sqrt(2 r H - H^2) (closed form; a test of the rolling sphere). */
export const rodRadiusClosedForm = (r, H) => (H >= r ? r : Math.sqrt(2 * r * H - H * H));

/** Protection angle (degrees) for the class and a height h (m) of the termination above the reference plane. Printed rows only between 2 m and the sphere radius;
 *  between rows a straight line (interpolated: true). Beyond the radius or where the table shows a dash: { angle: null }. */
export function protectionAngle(cls, h) {
  const ci = Object.keys(CLASSES).indexOf(cls);
  if (ci < 0 || !(h > 0)) return { angle: null, reason: 'input' };
  const rows = ANGLE_TABLE.map(([hh, a]) => [hh, a[ci]]);
  const last = rows.filter((r) => r[1] !== null).pop();
  if (h > last[0] + 1e-9) return { angle: null, reason: 'above' };
  if (h < rows[0][0]) return { angle: rows[0][1], interpolated: false, below: true };
  for (let i = 0; i < rows.length - 1; i++) {
    const [h0, a0] = rows[i], [h1, a1] = rows[i + 1];
    if (h >= h0 && h <= h1) {
      if (a1 === null) return h === h0 ? { angle: a0, interpolated: false } : { angle: null, reason: 'above' };
      return h === h0 ? { angle: a0, interpolated: false } : h === h1 ? { angle: a1, interpolated: false } : { angle: a0 + (a1 - a0) * (h - h0) / (h1 - h0), interpolated: true };
    }
  }
  return { angle: last[1], interpolated: false };
}

/** Is a point under a rod's cone of protection? rods [{ x, y, z0, z1 }] (z0 base, z1 tip); the reference plane of the point is its own z. */
export function protectedByAngle(cls, rods, p) {
  let best = null;
  for (const r of rods) {
    const h = r.z1 - p[2];
    if (!(h > 0)) continue;
    const a = protectionAngle(cls, h);
    if (a.angle === null) continue;
    const reach = h * Math.tan(a.angle * Math.PI / 180), d = Math.hypot(p[0] - r.x, p[1] - r.y);
    if (d <= reach + 1e-9) { if (!best || a.angle > best.angle) best = { rod: r, angle: a.angle, interpolated: !!a.interpolated, d, reach }; }
  }
  return best;
}

/** Number of down conductors from the perimeter and the class' typical distance, never fewer than two (marked in UNREAD as not read in the standard). */
export function downConductors(cls, perimeter) { const c = CLASSES[cls]; return c ? Math.max(2, Math.ceil(perimeter / c.down)) : null; }
/** Mesh-method air-termination for a flat roof: the number of conductors along each side so that no mesh is larger than the class' mesh width. */
export function meshConductors(cls, width, length) { const m = CLASSES[cls].mesh; return { alongWidth: Math.ceil(width / m) + 1, alongLength: Math.ceil(length / m) + 1, mesh: m, total: (Math.ceil(width / m) + 1) * length + (Math.ceil(length / m) + 1) * width }; }

/** Separation distance s = ki (kc/km) l (IEC 62305-3, DEHN p.149-153). kc from the number of down conductors (simplified) or `kc` given; km 1 (air) or 0.5 (solid). */
export function separation({ cls, n = 1, kc, material = 'air', l }) {
  const c = CLASSES[cls];
  if (!c || !(l >= 0)) return { ok: false };
  const kcv = kc ?? KC_SIMPLE[Math.min(3, Math.max(1, Math.floor(n)))], km = KM[material] ?? 1;
  return { ok: true, ki: c.ki, kc: kcv, km, s: c.ki * (kcv / km) * l, kcSource: kc === undefined ? 'simplified' : 'given' };
}
/** Detailed kc for n >= 4 down conductors of an air-termination ring system with type B earthing: kc = 1/(2n) + 0.1 + 0.2 cbrt(c/h) (DEHN worked case: n 4, c 12, h 4 gives 0.51). Marked "not checked". */
export const kcDetailed = ({ n, c, h }) => 1 / (2 * n) + 0.1 + 0.2 * Math.cbrt(c / h);
/** kc for two masts joined by a spanned conductor: (h + c)/(2h + c) (DEHN worked case 0.7 for h 9, c 12). */
export const kcMasts = ({ h, c }) => (h + c) / (2 * h + c);

// ------------------------------------------------------------------------------------------------ rolling sphere

/** Squared Euclidean distance transform of a 3-D grid (Felzenszwalb and Huttenlocher, 1-D lower envelope along each axis), in place.
 *  f: 0 at an obstacle cell, 1e20 elsewhere. src (optional Int32Array, the cell's own index at an obstacle) follows the minimum: afterwards the nearest obstacle cell. */
function edt1(f, src, n, stride, count, base) {
  const v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n), sd = src ? new Int32Array(n) : null;
  for (let line = 0; line < count; line++) {
    const o = base(line);
    for (let i = 0; i < n; i++) { d[i] = f[o + i * stride]; if (src) sd[i] = src[o + i * stride]; }
    let k = 0; v[0] = 0; z[0] = -1e30; z[1] = 1e30;
    for (let q = 1; q < n; q++) {
      let s;
      for (;;) { s = ((d[q] + q * q) - (d[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[k] = q; z[k] = -1e30; z[k + 1] = 1e30; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e30;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const dx = q - v[k]; f[o + q * stride] = dx * dx + d[v[k]]; if (src) src[o + q * stride] = sd[v[k]]; }
  }
}
function edt3(f, src, nx, ny, nz) {
  edt1(f, src, nx, 1, ny * nz, (l) => l * nx);
  edt1(f, src, ny, nx, nx * nz, (l) => { const x = l % nx, z = (l / nx) | 0; return z * nx * ny + x; });
  edt1(f, src, nz, nx * ny, nx * ny, (l) => l);
}

/** Sample points on triangles (positions flat [x,y,z...], indices flat) so that no sample is farther than `step` from the next. → Float64Array of xyz. */
export function sampleTriangles(positions, indices, step) {
  const out = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const e1 = [positions[b] - ax, positions[b + 1] - ay, positions[b + 2] - az], e2 = [positions[c] - ax, positions[c + 1] - ay, positions[c + 2] - az];
    const l1 = Math.hypot(...e1), l2 = Math.hypot(...e2), l3 = Math.hypot(e2[0] - e1[0], e2[1] - e1[1], e2[2] - e1[2]);
    const m = Math.max(1, Math.ceil(Math.max(l1, l2, l3) / step));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, w = j / m; out.push(ax + e1[0] * u + e2[0] * w, ay + e1[1] * u + e2[1] * w, az + e1[2] * u + e2[2] * w); }
  }
  return Float64Array.from(out);
}
function sampleSegments(segs, step) {
  const out = [];
  for (const s of segs) { const L = Math.hypot(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0), m = Math.max(1, Math.ceil(L / step)); for (let i = 0; i <= m; i++) { const u = i / m; out.push(s.x0 + (s.x1 - s.x0) * u, s.y0 + (s.y1 - s.y0) * u, s.z0 + (s.z1 - s.z0) * u); } }
  return Float64Array.from(out);
}
/** A rod { x, y, z0, z1 } or a conductor { x0, y0, z0, x1, y1, z1 } as a segment. */
export const rodSegment = (r) => ({ x0: r.x, y0: r.y, z0: r.z0, x1: r.x, y1: r.y, z1: r.z1 });

/** Closest point of triangle (a, b, c) to p (Ericson, Real-Time Collision Detection 5.1.5, public method). → [x, y, z] */
export function closestOnTriangle(p, a, b, c) {
  const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}
/** Distance from p to the segment s. */
export function distToSegment(p, s) {
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0, dz = s.z1 - s.z0, L2 = dx * dx + dy * dy + dz * dz;
  let u = L2 > 0 ? ((p[0] - s.x0) * dx + (p[1] - s.y0) * dy + (p[2] - s.z0) * dz) / L2 : 0;
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(p[0] - (s.x0 + dx * u), p[1] - (s.y0 + dy * u), p[2] - (s.z0 + dz * u));
}

/**
 * Roll the sphere. model = { positions, indices } (metres, z up); terminations = [segment] (rods and conductors); r = sphere radius (m).
 * opts = { h (grid step, m; default r/20 within 0.25 to 2), maxCells (default 12e6) }.
 * How: a grid of step h finds the centres the sphere can reach (distance >= r - 2h from structure, terminations and ground, connected to the sky; a
 * little generous, so a pocket the sphere only just does not fit in counts as reachable: on the safe side). Reachable centres near the surface of
 * distance r are then moved exactly onto it (alternating projection on the exact triangles) and tested exactly: the sphere must not overlap a
 * termination, and it must NOT touch one for the contact point on the structure to count as exposed.
 * → { ok, h, r, contacts: [[x,y,z]], nContacts, nSamples, nExposedSamples, fraction, zMaxExposed, regions }
 */
export function rollSphere(model, terminations, r, opts = {}) {
  if (!model || !model.positions || !model.positions.length) return { ok: false, bad: ['model'] };
  if (!(r > 0)) return { ok: false, bad: ['r'] };
  const P = model.positions, I = model.indices, segs = terminations || [];
  if (segs.length > 2000) return { ok: false, bad: ['terminations'] };
  let x0 = Infinity, y0 = Infinity, z1 = -Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z1 = Math.max(z1, P[i + 2]); }
  for (const s of segs) { x0 = Math.min(x0, s.x0, s.x1); x1 = Math.max(x1, s.x0, s.x1); y0 = Math.min(y0, s.y0, s.y1); y1 = Math.max(y1, s.y0, s.y1); z1 = Math.max(z1, s.z0, s.z1); }
  const maxCells = opts.maxCells || 12e6;
  let h = opts.h || Math.min(2, Math.max(0.25, r / 20));
  const pad = r + 3 * h;
  const dims = (hh) => [Math.ceil((x1 - x0 + 2 * pad) / hh) + 1, Math.ceil((y1 - y0 + 2 * pad) / hh) + 1, Math.ceil((z1 + r + 3 * hh) / hh) + 1];
  let [nx, ny, nz] = dims(h);
  while (nx * ny * nz > maxCells && !opts.h) { h *= 1.25; [nx, ny, nz] = dims(h); }
  if (nx * ny * nz > maxCells) return { ok: false, bad: ['size'], cells: nx * ny * nz };
  const ox = x0 - pad, oy = y0 - pad, N = nx * ny * nz, idx = (i, j, k) => (k * ny + j) * nx + i;
  const cellOf = (x, y, z) => [Math.floor((x - ox) / h), Math.floor((y - oy) / h), Math.floor(z / h)];
  const inside = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz;
  const INF = 1e20;
  const S = sampleTriangles(P, I, h * 0.5), T = sampleSegments(segs, h * 0.5);
  const dS = new Float64Array(N).fill(INF), src = new Int32Array(N).fill(-1), sVox = new Map();
  for (let q = 0; q < S.length; q += 3) { const [i, j, k] = cellOf(S[q], S[q + 1], S[q + 2]); if (!inside(i, j, k)) continue; const id = idx(i, j, k); if (dS[id] !== 0) { dS[id] = 0; src[id] = id; sVox.set(id, [S[q], S[q + 1], S[q + 2]]); } }
  const hasT = T.length > 0, dT = hasT ? new Float64Array(N).fill(INF) : null;
  for (let q = 0; q < T.length; q += 3) { const [i, j, k] = cellOf(T[q], T[q + 1], T[q + 2]); if (inside(i, j, k)) dT[idx(i, j, k)] = 0; }
  edt3(dS, src, nx, ny, nz); if (hasT) edt3(dT, null, nx, ny, nz);
  const tolR = 2 * h;
  const clear = new Uint8Array(N);
  for (let k = 0; k < nz; k++) { const gz = (k + 0.5) * h; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const id = idx(i, j, k); const d = Math.min(Math.sqrt(dS[id]) * h, hasT ? Math.sqrt(dT[id]) * h : INF, gz); clear[id] = d >= r - tolR ? 1 : 0; } }
  const reach = new Uint8Array(N), stack = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const id = idx(i, j, nz - 1); if (clear[id]) { reach[id] = 1; stack.push(id); } }
  const nb6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  while (stack.length) {
    const id = stack.pop(), i = id % nx, j = ((id / nx) | 0) % ny, k = (id / (nx * ny)) | 0;
    for (const [di, dj, dk] of nb6) { const a = i + di, b = j + dj, c = k + dk; if (!inside(a, b, c)) continue; const n = idx(a, b, c); if (clear[n] && !reach[n]) { reach[n] = 1; stack.push(n); } }
  }
  // triangle bins for the exact local queries
  const B = Math.max(2 * h, 2), bins = new Map(), key = (i, j, k) => i + ',' + j + ',' + k;
  const nTri = I.length / 3;
  for (let t = 0; t < nTri; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const lo = [0, 1, 2].map((m) => Math.min(P[a + m], P[b + m], P[c + m])), hi = [0, 1, 2].map((m) => Math.max(P[a + m], P[b + m], P[c + m]));
    for (let k = Math.floor(lo[2] / B); k <= Math.floor(hi[2] / B); k++) for (let j = Math.floor(lo[1] / B); j <= Math.floor(hi[1] / B); j++) for (let i = Math.floor(lo[0] / B); i <= Math.floor(hi[0] / B); i++) { const kk = key(i, j, k); const l = bins.get(kk); if (l) l.push(t); else bins.set(kk, [t]); }
  }
  const tri = (t) => [[P[I[t * 3] * 3], P[I[t * 3] * 3 + 1], P[I[t * 3] * 3 + 2]], [P[I[t * 3 + 1] * 3], P[I[t * 3 + 1] * 3 + 1], P[I[t * 3 + 1] * 3 + 2]], [P[I[t * 3 + 2] * 3], P[I[t * 3 + 2] * 3 + 1], P[I[t * 3 + 2] * 3 + 2]]];
  const near = (p, rad) => {
    const seen = new Set();
    for (let k = Math.floor((p[2] - rad) / B); k <= Math.floor((p[2] + rad) / B); k++) for (let j = Math.floor((p[1] - rad) / B); j <= Math.floor((p[1] + rad) / B); j++) for (let i = Math.floor((p[0] - rad) / B); i <= Math.floor((p[0] + rad) / B); i++) { const l = bins.get(key(i, j, k)); if (l) for (const t of l) seen.add(t); }
    return seen;
  };
  const closest = (c, around, rad) => { let best = null, bd = Infinity; for (const t of near(around, rad)) { const [a, b, d] = tri(t); const q = closestOnTriangle(c, a, b, d), dd = Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]); if (dd < bd) { bd = dd; best = q; } } return best ? { p: best, d: bd } : null; };
  const EPS = 1e-4, contacts = new Map();
  const cq = Math.max(h * 0.5, 0.05);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const id = idx(i, j, k);
    if (!reach[id]) continue;
    const gz = (k + 0.5) * h, ds = Math.sqrt(dS[id]) * h;
    if (Math.abs(ds - r) > tolR || gz < r - tolR) continue;
    const ps = sVox.get(src[id]);
    if (!ps) continue;
    let c = [ox + (i + 0.5) * h, oy + (j + 0.5) * h, gz], hit = closest(c, ps, 2.5 * h);
    if (!hit || hit.d < 1e-9) continue;
    let ok = false;
    for (let it = 0; it < 6 && hit; it++) {
      const u = [(c[0] - hit.p[0]) / hit.d, (c[1] - hit.p[1]) / hit.d, (c[2] - hit.p[2]) / hit.d];
      c = [hit.p[0] + u[0] * r, hit.p[1] + u[1] * r, hit.p[2] + u[2] * r];
      const again = closest(c, hit.p, 2.5 * h);
      if (!again) break;
      if (again.d >= r - EPS) { hit = { p: hit.p, d: r }; ok = true; break; }
      hit = again;
    }
    if (!ok || c[2] < r - EPS) continue;
    let touchesT = false, overlapsT = false;
    for (const s of segs) { const dd = distToSegment(c, s); if (dd < r - EPS) { overlapsT = true; break; } if (dd <= r + EPS) touchesT = true; }
    if (overlapsT || touchesT) continue;
    const kk = Math.round(hit.p[0] / cq) + ',' + Math.round(hit.p[1] / cq) + ',' + Math.round(hit.p[2] / cq);
    if (!contacts.has(kk)) contacts.set(kk, hit.p);
  }
  const list = [...contacts.values()];
  // which structure samples lie within 1.5 h of a contact point
  const cb = new Map(), cs = 1.5 * h;
  for (const p of list) { const kk = Math.floor(p[0] / cs) + ',' + Math.floor(p[1] / cs) + ',' + Math.floor(p[2] / cs); const l = cb.get(kk); if (l) l.push(p); else cb.set(kk, [p]); }
  let nExp = 0, zMax = -Infinity;
  for (const [, p] of sVox) {
    const bi = Math.floor(p[0] / cs), bj = Math.floor(p[1] / cs), bk = Math.floor(p[2] / cs);
    let hit = false;
    for (let a = -1; a <= 1 && !hit; a++) for (let b = -1; b <= 1 && !hit; b++) for (let c2 = -1; c2 <= 1 && !hit; c2++) { const l = cb.get((bi + a) + ',' + (bj + b) + ',' + (bk + c2)); if (l) for (const q of l) if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) <= cs) { hit = true; break; } }
    if (hit) nExp++;
  }
  for (const p of list) zMax = Math.max(zMax, p[2]);
  const cell = Math.max(2, h * 2), regions = new Map();
  for (const p of list) { const kk = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell) + ',' + Math.floor(p[2] / cell); const g = regions.get(kk); if (g) { g.n++; g.x += p[0]; g.y += p[1]; g.z += p[2]; } else regions.set(kk, { n: 1, x: p[0], y: p[1], z: p[2] }); }
  const reg = [...regions.values()].map((g) => ({ at: [g.x / g.n, g.y / g.n, g.z / g.n], n: g.n })).sort((a, b) => b.at[2] - a.at[2]);
  return { ok: true, h, r, cells: N, contacts: list, nContacts: list.length, nSamples: sVox.size, nExposedSamples: nExp, fraction: sVox.size ? nExp / sVox.size : 0, zMaxExposed: list.length ? zMax : null, regions: reg.slice(0, 200) };
}

/** A box (x0..x1, y0..y1, z0..z1) as triangles (12). → { positions, indices } */
export function boxModel(x0, y0, z0, x1, y1, z1) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 6, 2], [1, 5, 6], [2, 7, 3], [2, 6, 7], [3, 4, 0], [3, 7, 4]];
  return { positions: v.flat(), indices: f.flat() };
}
/** Merge models. */
export function mergeModels(list) { const positions = [], indices = []; for (const m of list) { const b = positions.length / 3; positions.push(...m.positions); for (const i of m.indices) indices.push(b + i); } return { positions, indices }; }

/** Check a structure against a class: rolling sphere (r of the class), then, for each exposed region, whether the protection angle would cover it. → summary */
export function checkStructure({ model, terminations = [], cls, r, h, maxCells }) {
  const c = CLASSES[cls];
  const radius = r ?? (c && c.r);
  const roll = rollSphere(model, terminations, radius, { h, maxCells });
  if (!roll.ok) return roll;
  const rods = terminations.filter((s) => s.x0 === s.x1 && s.y0 === s.y1).map((s) => ({ x: s.x0, y: s.y0, z0: Math.min(s.z0, s.z1), z1: Math.max(s.z0, s.z1) }));
  const byAngle = roll.regions.map((g) => ({ ...g, angle: rods.length ? protectedByAngle(cls, rods, g.at) : null }));
  return { ...roll, cls, radius, protectedSphere: roll.nContacts === 0, byAngle, rods: rods.length };
}
export { sphereRadiusFromCurrent };
