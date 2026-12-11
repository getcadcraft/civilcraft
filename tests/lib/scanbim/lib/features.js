/* SPDX-License-Identifier: Apache-2.0 */
/**
 * features.js — Scan to BIM beyond straight walls (FX.883): curved walls, straight stair flights, pipes, ducts, steel and
 * concrete columns and beams, ramps and sloped ceilings, PROPOSED from the points. DOM-free; nothing here changes a model.
 * Points are plain arrays in millimetres, z up. Runs, stairs and ramps are read along the building's two square directions and
 * the vertical only: a run at another angle is not found. Every proposal carries how far it sits from its points.
 *
 *   findStairs(P, { floor, ceiling, angle })  → { stairs, used (Uint8Array over P) }
 *   findCurves(xy, n, { thickness })          → { curves, used (Uint8Array over the slice points) }
 *   findLinear(P, mask, { floor, ceiling, angle }) → { runs, used }        mask = 1 for the points to look at
 *   findSlopes(P, mask, { floor })            → slopes
 *   arcPoints2(curve, step) → plan points along a curved wall's centre line · bulgeOf(curve)
 */
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const r1 = (v) => Math.round(v * 10) / 10;
const rms = (a) => (a.length ? Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) : null);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sorted = (a) => a.slice().sort((x, y) => x - y);
const at = (s, q) => s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
const turn = (angle) => ({ c: Math.cos(angle * D2R), s: Math.sin(angle * D2R) });
const toUV = (t, x, y) => [x * t.c + y * t.s, -x * t.s + y * t.c];
const toXY = (t, u, v) => [u * t.c - v * t.s, u * t.s + v * t.c];
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Cells of a Map("i,j" → value) joined when within `reach` cells of each other (and `same` agrees). */
function components(cells, reach, same = () => true) {
  const seen = new Set(), out = [];
  for (const k of cells.keys()) {
    if (seen.has(k)) continue;
    const q = [k]; seen.add(k);
    for (let h = 0; h < q.length; h++) {
      const [i, j] = q[h].split(',').map(Number);
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) {
        const nk = (i + a) + ',' + (j + b);
        if (!seen.has(nk) && cells.has(nk) && same(cells.get(q[h]), cells.get(nk))) { seen.add(nk); q.push(nk); }
      }
    }
    out.push(q);
  }
  return out;
}

/** Least squares circle through 2D points (flat [x, y, x, y…]). */
export function fitCircle(p) {
  const n = p.length / 2;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += p[2 * i]; my += p[2 * i + 1]; }
  mx /= n; my /= n;
  let uu = 0, uv = 0, vv = 0, uuu = 0, vvv = 0, uvv = 0, vuu = 0;
  for (let i = 0; i < n; i++) { const u = p[2 * i] - mx, v = p[2 * i + 1] - my; uu += u * u; uv += u * v; vv += v * v; uuu += u * u * u; vvv += v * v * v; uvv += u * v * v; vuu += v * u * u; }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-6) return null;
  const a = (uuu + uvv) / 2, b = (vvv + vuu) / 2, cu = (a * vv - b * uv) / det, cv = (b * uu - a * uv) / det;
  const R = Math.sqrt(cu * cu + cv * cv + (uu + vv) / n), cx = cu + mx, cy = cv + my;
  let e = 0;
  for (let i = 0; i < n; i++) { const d = Math.hypot(p[2 * i] - cx, p[2 * i + 1] - cy) - R; e += d * d; }
  return { cx, cy, R, rms: Math.sqrt(e / n) };
}

// ------------------------------------------------------------------------------------------------ curved walls
/** The longest unbroken stretch of angles (radians): { from, sweep, idx }. */
function arcRun(list, R, gap) {
  list.sort((a, b) => a.t - b.t);
  const n = list.length, g = gap / R;
  let cut = -1;
  for (let i = 0; i < n; i++) { const d = i ? list[i].t - list[i - 1].t : list[0].t + 2 * Math.PI - list[n - 1].t; if (d > g) { cut = i; break; } }
  if (cut < 0) return { from: list[0].t, sweep: 2 * Math.PI, idx: list.map((q) => q.i) };
  let best = null, run = [];
  const close = () => { if (run.length && (!best || run.length > best.length)) best = run; run = []; };
  let prev = null;
  for (let k = 0; k < n; k++) {
    const q = list[(cut + k) % n], t = q.t < list[cut].t ? q.t + 2 * Math.PI : q.t;
    if (prev != null && t - prev > g) close();
    run.push({ t, i: q.i }); prev = t;
  }
  close();
  return { from: best[0].t, sweep: best[best.length - 1].t - best[0].t, idx: best.map((q) => q.i) };
}

export function findCurves(xy, n, { thickness = 150, minRadius = 800, maxRadius = 30000, minLength = 1500 } = {}) {
  const used = new Uint8Array(n), skip = new Uint8Array(n);
  if (n < 200) return { curves: [], used };
  // points on long straight lines along an axis are straight walls, not curves
  for (const ax of [0, 1]) {
    const lines = new Map();
    for (let i = 0; i < n; i++) { const k = Math.floor(xy[2 * i + ax] / 30); let l = lines.get(k); if (!l) lines.set(k, l = []); l.push(i); }
    for (const l of lines.values()) {
      if (l.length < 25) continue;
      l.sort((a, b) => xy[2 * a + 1 - ax] - xy[2 * b + 1 - ax]);
      let s = 0;
      for (let i = 1; i <= l.length; i++) {
        if (i === l.length || xy[2 * l[i] + 1 - ax] - xy[2 * l[i - 1] + 1 - ax] > 300) {
          if (xy[2 * l[i - 1] + 1 - ax] - xy[2 * l[s] + 1 - ax] >= 1400) for (let k = s; k < i; k++) skip[l[k]] = 1;
          s = i;
        }
      }
    }
  }
  const step = Math.max(1, Math.ceil(n / 12000)), rand = rng(1), found = [];
  for (let round = 0; round < 8; round++) {
    const S = [];
    for (let i = 0; i < n; i += step) if (!skip[i] && !used[i]) S.push(i);
    if (S.length < 80) break;
    const grid = new Map();
    for (const i of S) { const k = Math.floor(xy[2 * i] / 750) + ',' + Math.floor(xy[2 * i + 1] / 750); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
    let best = null;
    for (let it = 0; it < 500; it++) {
      const a = S[Math.floor(rand() * S.length)], ci = Math.floor(xy[2 * a] / 750), cj = Math.floor(xy[2 * a + 1] / 750), near = [];
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const l = grid.get((ci + u) + ',' + (cj + v)); if (l) near.push(...l); }
      if (near.length < 3) continue;
      const b = near[Math.floor(rand() * near.length)], c = near[Math.floor(rand() * near.length)];
      const f = fitCircle([xy[2 * a], xy[2 * a + 1], xy[2 * b], xy[2 * b + 1], xy[2 * c], xy[2 * c + 1]]);
      if (!f || !(f.R >= minRadius && f.R <= maxRadius)) continue;
      const inl = [];
      for (const i of S) if (Math.abs(Math.hypot(xy[2 * i] - f.cx, xy[2 * i + 1] - f.cy) - f.R) < 30) inl.push({ i, t: Math.atan2(xy[2 * i + 1] - f.cy, xy[2 * i] - f.cx) });
      if (inl.length < 60 || (best && inl.length <= best.n)) continue;
      const run = arcRun(inl, f.R, 300);
      if (run.sweep * f.R < minLength || run.sweep < 30 * D2R || f.R * (1 - Math.cos(Math.min(run.sweep, Math.PI) / 2)) < 150) continue;
      if (!best || run.idx.length > best.n) best = { n: run.idx.length, f, idx: run.idx };
    }
    if (!best) break;
    // fit again on the run, then take every point of the slice on it
    let f = fitCircle(best.idx.flatMap((i) => [xy[2 * i], xy[2 * i + 1]])) || best.f, run = null;
    for (let pass = 0; pass < 2 && f; pass++) {
      const inl = [];
      for (let i = 0; i < n; i++) if (!used[i] && Math.abs(Math.hypot(xy[2 * i] - f.cx, xy[2 * i + 1] - f.cy) - f.R) < 30) inl.push({ i, t: Math.atan2(xy[2 * i + 1] - f.cy, xy[2 * i] - f.cx) });
      if (inl.length < 60) break;
      run = arcRun(inl, f.R, 300);
      f = fitCircle(run.idx.flatMap((i) => [xy[2 * i], xy[2 * i + 1]]));
    }
    if (!f || !run) break;
    for (const i of run.idx) used[i] = 1;
    if (f.rms < 18 && f.R >= minRadius && f.R <= maxRadius && run.sweep * f.R >= minLength && run.sweep >= 30 * D2R) found.push({ cx: f.cx, cy: f.cy, R: f.R, from: run.from, sweep: run.sweep, rms: f.rms, n: run.idx.length });
  }
  // two faces of one wall are two circles about one centre
  const curves = [], paired = new Set();
  found.sort((a, b) => a.R - b.R);
  for (let i = 0; i < found.length; i++) {
    if (paired.has(i)) continue;
    const a = found[i];
    let R = a.R, t = thickness, from = 'assumed';
    for (let j = i + 1; j < found.length; j++) {
      const b = found[j];
      if (paired.has(j) || Math.hypot(a.cx - b.cx, a.cy - b.cy) > 150 || b.R - a.R < 60 || b.R - a.R > 500) continue;
      paired.add(j); t = Math.round((b.R - a.R) / 5) * 5; R = (a.R + b.R) / 2; from = 'points'; break;
    }
    if (from === 'assumed') R = a.R + t / 2;   // one face: taken as the inner one, seen from the centre side
    curves.push({ id: 'k' + (curves.length + 1), center: [a.cx, a.cy], radius: r1(R), start: a.from, sweep: Math.min(a.sweep, 2 * Math.PI), thickness: t, thicknessFrom: from, deviation: { rms: r1(a.rms), n: a.n } });
  }
  return { curves, used };
}
/** Points along a curved wall's centre line. */
export function arcPoints2(k, step = 300) {
  const m = Math.max(2, Math.ceil((k.sweep * k.radius) / step)), out = [];
  for (let i = 0; i <= m; i++) { const t = k.start + (k.sweep * i) / m; out.push([k.center[0] + k.radius * Math.cos(t), k.center[1] + k.radius * Math.sin(t)]); }
  return out;
}
/** The wall pieces to draw: a, b and bulge = tan(angle / 4); more than half a circle is drawn as two. */
export function bulgeOf(k) {
  const parts = k.sweep > Math.PI + 1e-6 ? 2 : 1, d = k.sweep / parts, p = (t) => [k.center[0] + k.radius * Math.cos(t), k.center[1] + k.radius * Math.sin(t)];
  return Array.from({ length: parts }, (_, i) => ({ a: p(k.start + i * d), b: p(k.start + (i + 1) * d), bulge: Math.tan(d / 4) }));
}

// ------------------------------------------------------------------------------------------------ stairs: level patches that step up
export function findStairs(P, { floor, ceiling = null, angle = 0, cell = 60 }) {
  const t = turn(angle), used = new Uint8Array(P.n), cols = new Map(), top = ceiling != null ? ceiling - 150 : floor + 4500;
  for (let i = 0; i < P.n; i++) {
    if (P.z[i] < floor + 80 || P.z[i] > top) continue;
    const [u, v] = toUV(t, P.x[i], P.y[i]), k = Math.floor(u / cell) + ',' + Math.floor(v / cell);
    let c = cols.get(k); if (!c) cols.set(k, c = []); c.push([P.z[i], u, v]);
  }
  // level samples: in one plan cell, a thin group of heights (a wall's heights run on without a break, so it gives none)
  const levels = new Map(), box = new Map();   // "i,j" → [z] · "i,j@z" → [u0, u1, v0, v1] of its points
  for (const [k, pts] of cols) {
    pts.sort((a, b) => a[0] - b[0]);
    const zs = pts.map((q) => q[0]);
    let s = 0;
    for (let i = 1; i <= zs.length; i++) if (i === zs.length || zs[i] - zs[i - 1] > 40) {
      if (i - s >= 3 && zs[i - 1] - zs[s] <= 45) {
        let l = levels.get(k); if (!l) levels.set(k, l = []);
        const z = at(zs.slice(s, i), 0.5), b = [Infinity, -Infinity, Infinity, -Infinity];
        for (let m = s; m < i; m++) { b[0] = Math.min(b[0], pts[m][1]); b[1] = Math.max(b[1], pts[m][1]); b[2] = Math.min(b[2], pts[m][2]); b[3] = Math.max(b[3], pts[m][2]); }
        l.push(z); box.set(k + '@' + z, b);
      }
      s = i;
    }
  }
  const patches = [], taken = new Set();
  for (const [k0, list] of levels) for (const z0 of list) {
    if (taken.has(k0 + '@' + z0)) continue;
    taken.add(k0 + '@' + z0);
    const q = [[k0, z0]];
    for (let h = 0; h < q.length; h++) {
      const [i, j] = q[h][0].split(',').map(Number);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const nk = (i + a) + ',' + (j + b);
        for (const z of levels.get(nk) || []) if (!taken.has(nk + '@' + z) && Math.abs(z - q[h][1]) < 25) { taken.add(nk + '@' + z); q.push([nk, z]); }
      }
    }
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [k, z] of q) { const b = box.get(k + '@' + z); u0 = Math.min(u0, b[0]); u1 = Math.max(u1, b[1]); v0 = Math.min(v0, b[2]); v1 = Math.max(v1, b[3]); }
    const du = u1 - u0, dv = v1 - v0, short = Math.min(du, dv), long = Math.max(du, dv);
    if (short < 90 || short > 450 || long < 500 || long > 3000 || q.length < 0.6 * (du / cell) * (dv / cell)) continue;
    const zs = q.map((x) => x[1]);
    patches.push({ z: mean(zs), u: (u0 + u1) / 2, v: (v0 + v1) / 2, du, dv, zs });
  }
  patches.sort((a, b) => a.z - b.z);
  const stairs = [], inChain = new Set();
  for (const p of patches) {
    if (inChain.has(p)) continue;
    let best = null;
    for (const [ax, sign] of [['u', 1], ['u', -1], ['v', 1], ['v', -1]]) {
      const cross = ax === 'u' ? 'v' : 'u', chain = [p];
      for (;;) {
        const a = chain[chain.length - 1];
        const next = patches.find((b) => !inChain.has(b) && b.z - a.z > 120 && b.z - a.z < 230 && (b[ax] - a[ax]) * sign > 170 && (b[ax] - a[ax]) * sign < 430 && Math.abs(b[cross] - a[cross]) < 200);
        if (!next) break;
        chain.push(next);
      }
      if (!best || chain.length > best.chain.length) best = { ax, sign, cross, chain };
    }
    const { ax, sign, cross, chain } = best;
    if (chain.length < 3) continue;
    const last = chain[chain.length - 1], m = chain.length - 1;
    const riser = (last.z - p.z) / m;
    // the going and the first tread's place: a straight line through every tread centre
    const xs = chain.map((c, i) => i), us = chain.map((c) => c[ax] * sign), mx = mean(xs), mu = mean(us);
    const going = xs.reduce((a, x, i) => a + (x - mx) * (us[i] - mu), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0), first = (mu - going * mx) * sign;
    const below = Math.round((p.z - floor) / riser) - 1;   // treads under the lowest one seen
    if (below < 0 || below > 3) continue;
    for (const c of chain) inChain.add(c);
    const treads = chain.length + below;
    const width = Math.round((at(sorted(chain.map((c) => (cross === 'v' ? c.dv : c.du))), 0.5)) / 10) * 10;
    const sPos = first - sign * going * (below + 0.5), cPos = mean(chain.map((c) => c[cross]));
    const start = ax === 'u' ? toXY(t, sPos, cPos) : toXY(t, cPos, sPos);
    const dir = angle + (ax === 'u' ? (sign > 0 ? 0 : 180) : (sign > 0 ? 90 : -90));
    const dev = chain.flatMap((c, i) => c.zs.map((z) => z - (p.z + i * riser)));
    const st = { id: 's' + (stairs.length + 1), start: [r1(start[0]), r1(start[1])], angle: r1(dir), width, riser: r1(riser), going: Math.round(going), risers: treads + 1, rise: Math.round(riser * (treads + 1)), deviation: { rms: r1(rms(dev)), n: dev.length } };
    stairs.push(st);
    // every point of the flight (treads, risers) is the stair's
    const c = Math.cos(st.angle * D2R), s = Math.sin(st.angle * D2R);
    for (let i = 0; i < P.n; i++) {
      const dx = P.x[i] - st.start[0], dy = P.y[i] - st.start[1], along = dx * c + dy * s, across = -dx * s + dy * c;
      if (along < -60 || along > treads * going + 60 || Math.abs(across) > width / 2 + 60) continue;
      const line = floor + (Math.max(0, along) / going + 1) * riser;
      if (P.z[i] > floor + 60 && P.z[i] < line + 50) used[i] = 1;
    }
  }
  return { stairs, used };
}

// ------------------------------------------------------------------------------------------------ pipes, ducts, columns, beams
/** What a cross-section (flat [p, q…]) is: round, an I section, a box, or nothing we know. */
export function readSection(pts) {
  const n = pts.length / 2, ps = [], qs = [];
  for (let i = 0; i < n; i++) { ps.push(pts[2 * i]); qs.push(pts[2 * i + 1]); }
  const sp = sorted(ps), sq = sorted(qs), p0 = at(sp, 0.005), p1 = at(sp, 0.995), q0 = at(sq, 0.005), q1 = at(sq, 0.995);
  const W = p1 - p0, H = q1 - q0, cp = (p0 + p1) / 2, cq = (q0 + q1) / 2;
  if (Math.max(W, H) < 30 || Math.max(W, H) > 850) return null;
  const f = fitCircle(pts);
  if (f && f.R >= 15 && f.R <= 375 && f.rms <= Math.max(7, 0.05 * f.R) && Math.max(W, H) <= 2.25 * f.R) {
    const bins = new Set();
    for (let i = 0; i < n; i++) bins.add(Math.floor(((Math.atan2(qs[i] - f.cy, ps[i] - f.cx) + Math.PI) / (2 * Math.PI)) * 24) % 24);
    if (bins.size >= 10) return { shape: 'round', w: 2 * f.R, h: 2 * f.R, cp: f.cx, cq: f.cy, rms: f.rms };
  }
  if (W < 80 || H < 80) return null;
  // an I section: between the flanges the points sit only at the middle (the web)
  for (const [A, B, size, other, centre] of [[ps, qs, W, H, cp], [qs, ps, H, W, cq]]) {
    const lo = A === ps ? q0 : p0;
    let mid = 0, web = 0;
    const ends = [new Set(), new Set()];
    for (let i = 0; i < n; i++) {
      const b = (B[i] - lo) / other;
      if (b > 0.2 && b < 0.8) { mid++; if (Math.abs(A[i] - centre) < 0.22 * size) web++; }
      else if (b < 0.12 || b > 0.88) ends[b < 0.5 ? 0 : 1].add(Math.floor((A[i] - centre) / size * 8));
    }
    if (mid > 0.12 * n && web >= 0.9 * mid && ends[0].size >= 6 && ends[1].size >= 6) {
      const dev = [];
      for (let i = 0; i < n; i++) dev.push(Math.min(Math.abs(A[i] - centre), Math.abs(B[i] - lo), Math.abs(B[i] - lo - other), 15));
      return { shape: 'i', w: size, h: other, flangeAlong: A === ps ? 'p' : 'q', cp, cq, rms: rms(dev) };
    }
  }
  const dev = [];
  for (let i = 0; i < n; i++) dev.push(Math.min(ps[i] - p0, p1 - ps[i], qs[i] - q0, q1 - qs[i]));
  const on = dev.filter((d) => d < 25);
  if (on.length >= 0.85 * n) return { shape: 'rect', w: W, h: H, cp, cq, rms: rms(on) };
  return null;
}

export function findLinear(P, mask, { floor, ceiling = null, angle = 0, slice = 100, cell = 40, minLength = 800 }) {
  const t = turn(angle), used = new Uint8Array(P.n), runs = [];
  const U = new Float64Array(P.n), V = new Float64Array(P.n);
  for (let i = 0; i < P.n; i++) if (mask[i]) { const q = toUV(t, P.x[i], P.y[i]); U[i] = q[0]; V[i] = q[1]; }
  const height = ceiling != null ? ceiling - floor : 2700;
  for (const axis of ['z', 'u', 'v']) {
    const D = axis === 'z' ? P.z : axis === 'u' ? U : V, A = axis === 'u' ? V : U, B = axis === 'z' ? V : P.z;
    const slices = new Map();
    for (let i = 0; i < P.n; i++) if (mask[i] && !used[i]) { const k = Math.floor(D[i] / slice); let l = slices.get(k); if (!l) slices.set(k, l = []); l.push(i); }
    const open = [], done = [];
    for (const k of [...slices.keys()].sort((a, b) => a - b)) {
      const cells = new Map();
      for (const i of slices.get(k)) { const c = Math.floor(A[i] / cell) + ',' + Math.floor(B[i] / cell); let l = cells.get(c); if (!l) cells.set(c, l = []); l.push(i); }
      for (const comp of components(cells, 2)) {
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        const idx = [];
        for (const c of comp) for (const i of cells.get(c)) { idx.push(i); a0 = Math.min(a0, A[i]); a1 = Math.max(a1, A[i]); b0 = Math.min(b0, B[i]); b1 = Math.max(b1, B[i]); }
        if (idx.length < 6 || a1 - a0 > 850 || b1 - b0 > 850) continue;
        const b = { a: (a0 + a1) / 2, b: (b0 + b1) / 2, w: a1 - a0, h: b1 - b0 };
        const c = open.find((o) => k - o.k <= 4 && o.k !== k && Math.abs(o.a - b.a) < 60 && Math.abs(o.b - b.b) < 60 && Math.abs(o.w - b.w) < 120 && Math.abs(o.h - b.h) < 120);
        if (c) { c.k = k; c.count++; for (const i of idx) c.idx.push(i); }
        else open.push({ ...b, k, count: 1, k0: k, idx });
      }
      for (let i = open.length - 1; i >= 0; i--) if (k - open[i].k > 4) done.push(...open.splice(i, 1));
    }
    done.push(...open);
    for (const c of done) {
      const span = (c.k - c.k0 + 1) * slice;
      if (span < minLength || c.count < 0.6 * (c.k - c.k0 + 1)) continue;
      const ds = sorted(c.idx.map((i) => D[i]));
      let d0 = at(ds, 0.002), d1 = at(ds, 0.998);
      // an upright that reaches the floor or ceiling goes all the way: the points there were set aside as floor and ceiling
      if (axis === 'z') { if (d0 - floor < 120) d0 = floor; if (ceiling != null && ceiling - d1 < 150) d1 = ceiling; }
      const len = d1 - d0;
      if (len < minLength) continue;
      const step = Math.max(1, Math.floor(c.idx.length / 4000)), pts = [];
      for (let m = 0; m < c.idx.length; m += step) pts.push(A[c.idx[m]], B[c.idx[m]]);
      const s = readSection(pts);
      if (!s) continue;
      const vertical = axis === 'z';
      let kind;
      if (vertical) {
        const full = len >= Math.max(1500, 0.7 * height);
        if (s.shape === 'i') { if (!full) continue; kind = 'steelcolumn'; }
        else if (s.shape === 'rect') { if (!full || Math.max(s.w, s.h) < 150) continue; kind = 'column'; }
        else kind = full && s.w >= 200 ? 'column' : 'pipe';
      } else if (s.shape === 'i') { if (s.flangeAlong !== 'p') continue; kind = 'beam'; }
      else if (s.shape === 'round') kind = s.w > 220 ? 'duct' : 'pipe';
      else kind = 'duct';
      for (const i of c.idx) used[i] = 1;
      const end = (d) => {
        if (vertical) { const q = toXY(t, s.cp, s.cq); return [r1(q[0]), r1(q[1]), r1(d - floor)]; }
        const q = axis === 'u' ? toXY(t, d, s.cp) : toXY(t, s.cp, d);
        return [r1(q[0]), r1(q[1]), r1(s.cq - floor)];
      };
      // an I column: the web runs along p when the flanges are along q; the angle turns the section's width onto the flanges
      const turnBy = vertical ? angle + (s.shape === 'i' && s.flangeAlong === 'q' ? 90 : 0) : angle + (axis === 'u' ? 0 : 90);
      runs.push({ id: 'p' + (runs.length + 1), kind, shape: s.shape, vertical, a: end(d0), b: end(d1), w: Math.round(s.w), h: Math.round(s.h), angle: r1(turnBy), length: Math.round(len), deviation: { rms: r1(s.rms), n: c.idx.length } });
    }
  }
  return { runs: joinRuns(runs), used };
}
/** Pieces of the same section on one line, up to 1.2 m apart, are one run. */
function joinRuns(runs) {
  const out = [];
  for (const r of runs) {
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]), d = [(r.b[0] - r.a[0]) / L, (r.b[1] - r.a[1]) / L, (r.b[2] - r.a[2]) / L];
    const along = (p, o, e) => (p[0] - o[0]) * e[0] + (p[1] - o[1]) * e[1] + (p[2] - o[2]) * e[2];
    const m = out.find((q) => {
      if (q.kind !== r.kind || q.shape !== r.shape || q.vertical !== r.vertical || Math.abs(q.w - r.w) > 40 || Math.abs(q.h - r.h) > 40) return false;
      const t0 = along(r.a, q.a, d), t1 = along(r.b, q.a, d);
      const off = Math.hypot(r.a[0] - q.a[0] - d[0] * t0, r.a[1] - q.a[1] - d[1] * t0, r.a[2] - q.a[2] - d[2] * t0);
      return off < 40 && Math.max(t0 - along(q.b, q.a, d), -t1) < 1200 && Math.abs(along(q.b, q.a, d) - Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2])) < 60;
    });
    if (!m) { out.push(r); continue; }
    const ends = [m.a, m.b, r.a, r.b].sort((x, y) => along(x, m.a, d) - along(y, m.a, d));
    if (r.deviation.n > m.deviation.n) { m.w = r.w; m.h = r.h; }
    m.a = ends[0]; m.b = ends[3];
    m.length = Math.round(Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]));
    m.deviation = { rms: r1((m.deviation.rms * m.deviation.n + r.deviation.rms * r.deviation.n) / (m.deviation.n + r.deviation.n)), n: m.deviation.n + r.deviation.n };
  }
  out.forEach((r, i) => { r.id = 'p' + (i + 1); });
  return out;
}

// ------------------------------------------------------------------------------------------------ ramps and sloped ceilings
/** Smallest-spread direction of a symmetric 3x3 (Jacobi): { n: [x, y, z], spread }. */
function normalOf(m) {
  const a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 24; it++) {
    let p = 0, q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) q = 2;
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-9) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  const e = [a[0][0], a[1][1], a[2][2]], i = e.indexOf(Math.min(...e));
  let n = [v[0][i], v[1][i], v[2][i]];
  if (n[2] < 0) n = n.map((x) => -x);
  return { n, spread: Math.sqrt(Math.max(0, e[i])) };
}

export function findSlopes(P, mask, { floor, size = 250, minArea = 1.5e6 }) {
  const vox = new Map();
  let ox = Infinity, oy = Infinity;
  for (let i = 0; i < P.n; i++) if (mask[i]) { ox = Math.min(ox, P.x[i]); oy = Math.min(oy, P.y[i]); }
  for (let i = 0; i < P.n; i++) if (mask[i]) {
    const k = Math.floor((P.x[i] - ox) / size) + ',' + Math.floor((P.y[i] - oy) / size) + ',' + Math.floor((P.z[i] - floor) / size);
    let l = vox.get(k); if (!l) vox.set(k, l = []); l.push(i);
  }
  const flat = new Map();
  for (const [k, l] of vox) {
    if (l.length < 12) continue;
    let x = 0, y = 0, z = 0;
    for (const i of l) { x += P.x[i] - ox; y += P.y[i] - oy; z += P.z[i] - floor; }
    x /= l.length; y /= l.length; z /= l.length;
    const m = [0, 0, 0, 0, 0, 0];
    for (const i of l) { const a = P.x[i] - ox - x, b = P.y[i] - oy - y, c = P.z[i] - floor - z; m[0] += a * a; m[1] += a * b; m[2] += a * c; m[3] += b * b; m[4] += b * c; m[5] += c * c; }
    const f = normalOf(m.map((v) => v / l.length)), tilt = Math.acos(Math.min(1, f.n[2])) * R2D;
    if (f.spread < 15 && tilt > 3 && tilt < 65) flat.set(k, { n: f.n, c: [x, y, z], l });
  }
  const seen = new Set(), out = [];
  for (const [k0, v0] of flat) {
    if (seen.has(k0)) continue;
    seen.add(k0);
    const q = [k0];
    for (let h = 0; h < q.length; h++) {
      const [i, j, m] = q[h].split(',').map(Number), a = flat.get(q[h]);
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
        const nk = (i + x) + ',' + (j + y) + ',' + (m + z), b = flat.get(nk);
        if (!b || seen.has(nk)) continue;
        const dot = v0.n[0] * b.n[0] + v0.n[1] * b.n[1] + v0.n[2] * b.n[2];
        const off = Math.abs(a.n[0] * (b.c[0] - a.c[0]) + a.n[1] * (b.c[1] - a.c[1]) + a.n[2] * (b.c[2] - a.c[2]));
        if (dot > Math.cos(7 * D2R) && off < 35) { seen.add(nk); q.push(nk); }
      }
    }
    const idx = [];
    for (const k of q) for (const i of flat.get(k).l) idx.push(i);
    if (idx.length < 100) continue;
    let x = 0, y = 0, z = 0;
    for (const i of idx) { x += P.x[i] - ox; y += P.y[i] - oy; z += P.z[i] - floor; }
    x /= idx.length; y /= idx.length; z /= idx.length;
    const m = [0, 0, 0, 0, 0, 0];
    for (const i of idx) { const a = P.x[i] - ox - x, b = P.y[i] - oy - y, c = P.z[i] - floor - z; m[0] += a * a; m[1] += a * b; m[2] += a * c; m[3] += b * b; m[4] += b * c; m[5] += c * c; }
    const f = normalOf(m.map((v) => v / idx.length)), pitch = Math.acos(Math.min(1, f.n[2])) * R2D, hl = Math.hypot(f.n[0], f.n[1]);
    if (pitch < 3 || hl < 1e-6) continue;
    const up = [-f.n[0] / hl, -f.n[1] / hl], along = [up[1], -up[0]];   // up the slope, and along the low edge
    let a0 = Infinity, a1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    const dev = [];
    for (const i of idx) {
      const dx = P.x[i] - ox - x, dy = P.y[i] - oy - y, a = dx * along[0] + dy * along[1], s = dx * up[0] + dy * up[1];
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); s0 = Math.min(s0, s); s1 = Math.max(s1, s);
      dev.push((dx * f.n[0] + dy * f.n[1] + (P.z[i] - floor - z) * f.n[2]));
    }
    if ((a1 - a0) * (s1 - s0) < minArea || (a1 - a0) < 600) continue;
    const p = (a, s) => [r1(ox + x + along[0] * a + up[0] * s), r1(oy + y + along[1] * a + up[1] * s)];
    const rise = Math.tan(pitch * D2R);
    let low = z + rise * s0;
    const high = z + rise * s1;
    // a ramp starts on the floor: its first centimetres lie among the floor's points
    if (low < 250 && low > 0 && pitch <= 12) { s0 -= low / rise; low = 0; }
    const kind = low < 250 && pitch <= 12 ? 'ramp' : low > 1500 ? 'ceiling' : null;
    if (!kind) continue;
    out.push({ id: 'r' + (out.length + 1), kind, points: [p(a0, s0), p(a1, s0), p(a1, s1), p(a0, s1)], pitch: r1(pitch), base: Math.round(low), rise: Math.round(high - low), width: Math.round(a1 - a0), run: Math.round(s1 - s0),
      area: r1(((a1 - a0) * (s1 - s0)) / 1e6), deviation: { rms: r1(rms(dev)), n: idx.length } });
  }
  return out;
}
