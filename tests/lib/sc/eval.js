/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * eval.js — cc-sc (0.12 ORS4.46): points and derivatives of every curve, surface and pcurve kind a .sc body record holds,
 * in 64-bit, DOM-free. Written from the format's published description (the record's parameter conventions); no code taken.
 * Millimeters, radians.
 *
 *   curveEval(record) → { kind, d(t) → [x,y,z, dx,dy,dz] (a reused array: copy what you keep), at(t) → [x,y,z], knots? }
 *   pcurveEval(record) → { at(t) → [u,v] }
 *   surfaceEval(record) → { kind, d(u,v) → [p0..2, du3..5, dv6..8] (reused), at(u,v), periodU, periodV, lo/hi (finite
 *       natural bounds or null), project(p, u0, v0) → { u, v, dist }, seeds() → [[u,v]…] }
 */
export class ScError extends Error {
  constructor(code, vars = {}) { super(code + (vars && Object.keys(vars).length ? ' ' + JSON.stringify(vars) : '')); this.name = 'ScError'; this.code = code; this.vars = vars; }
}
export const fail = (code, vars) => { throw new ScError(code, vars); };

export const TAU = 2 * Math.PI;
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit = (a) => { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };

// ---------------------------------------------------------------- B-spline basis

/** The knot span holding t (clamped to the active domain [U[p], U[n]]), n = number of control points. */
function span(U, p, n, t) {
  if (t >= U[n]) { let s = n - 1; while (s > p && U[s] === U[s + 1]) s--; return s; }
  if (t <= U[p]) { let s = p; while (s < n - 1 && U[s] === U[s + 1]) s++; return s; }
  let lo = p, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t < U[m]) hi = m; else lo = m; }
  return lo;
}

/** The p+1 non-zero basis functions at t into N, and their first derivatives into D. work: Float64Array(3*(p+1)). */
function basis(U, p, s, t, N, D, left, right) {
  N[0] = 1;
  let prev = null;
  for (let j = 1; j <= p; j++) {
    if (j === p) { prev = prev || new Float64Array(p); for (let r = 0; r < p; r++) prev[r] = N[r]; }
    left[j] = t - U[s + 1 - j]; right[j] = U[s + j] - t;
    let saved = 0;
    for (let r = 0; r < j; r++) {
      const den = right[r + 1] + left[j - r];
      const temp = den !== 0 ? N[r] / den : 0;
      N[r] = saved + right[r + 1] * temp;
      saved = left[j - r] * temp;
    }
    N[j] = saved;
  }
  // N'_{i,p} = p (N_{i,p-1} / (U[i+p]-U[i]) - N_{i+1,p-1} / (U[i+p+1]-U[i+1])); prev[r] is N_{s-p+1+r, p-1}
  for (let r = 0; r <= p; r++) {
    const i = s - p + r;
    let d = 0;
    if (r > 0) { const den = U[i + p] - U[i]; if (den !== 0) d += prev[r - 1] / den; }
    if (r < p) { const den = U[i + p + 1] - U[i + 1]; if (den !== 0) d -= prev[r] / den; }
    D[r] = p * d;
  }
}

/** A flat Float64Array of homogeneous [x w, y w, z w, w] from points (n×dim) or homogeneous rows. */
function flat(rows, rational, dim) {
  const out = new Float64Array(rows.length * 4);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    out[i * 4] = r[0]; out[i * 4 + 1] = r[1];
    out[i * 4 + 2] = dim === 3 ? r[2] : 0;
    out[i * 4 + 3] = rational ? r[dim] : 1;
  }
  return out;
}

function splineCurve(knots, rows, rational, dim) {
  const n = rows.length, p = knots.length - n - 1;
  const U = Float64Array.from(knots), P = flat(rows, rational, dim);
  const N = new Float64Array(p + 1), D = new Float64Array(p + 1), L = new Float64Array(p + 1), R = new Float64Array(p + 1);
  const out = new Float64Array(6);
  const d = (t) => {
    const lo = U[p], hi = U[n];
    const tt = t < lo ? lo : t > hi ? hi : t;
    const s = span(U, p, n, tt);
    basis(U, p, s, tt, N, D, L, R);
    let x = 0, y = 0, z = 0, w = 0, dx = 0, dy = 0, dz = 0, dw = 0;
    for (let r = 0; r <= p; r++) {
      const o = (s - p + r) * 4, a = N[r], b = D[r];
      x += a * P[o]; y += a * P[o + 1]; z += a * P[o + 2]; w += a * P[o + 3];
      dx += b * P[o]; dy += b * P[o + 1]; dz += b * P[o + 2]; dw += b * P[o + 3];
    }
    const cx = x / w, cy = y / w, cz = z / w;
    out[0] = cx; out[1] = cy; out[2] = cz;
    out[3] = (dx - dw * cx) / w; out[4] = (dy - dw * cy) / w; out[5] = (dz - dw * cz) / w;
    return out;
  };
  const breaks = [U[p]];
  for (let i = p + 1; i <= n; i++) if (U[i] > breaks[breaks.length - 1]) breaks.push(U[i]);
  return { degree: p, domain: [U[p], U[n]], breaks, d };
}

/** Tensor-product (rational) B-spline surface. rows[i][j], i along u. */
function splineSurface(uk, vk, rows, rational) {
  const nu = rows.length, nv = rows[0].length, p = uk.length - nu - 1, q = vk.length - nv - 1;
  const U = Float64Array.from(uk), V = Float64Array.from(vk);
  const P = new Float64Array(nu * nv * 4);
  for (let i = 0; i < nu; i++) P.set(flat(rows[i], rational, 3), i * nv * 4);
  const Nu = new Float64Array(p + 1), Du = new Float64Array(p + 1), Nv = new Float64Array(q + 1), Dv = new Float64Array(q + 1);
  const L = new Float64Array(Math.max(p, q) + 1), R = new Float64Array(Math.max(p, q) + 1);
  const out = new Float64Array(9);
  const u0 = U[p], u1 = U[nu], v0 = V[q], v1 = V[nv];
  // closed in a direction: the first and last control rows are the same points with the same weights (within 1e-9 of the net)
  let ext = 0;
  for (let k = 0; k < P.length; k += 4) ext = Math.max(ext, Math.abs(P[k] / P[k + 3]), Math.abs(P[k + 1] / P[k + 3]), Math.abs(P[k + 2] / P[k + 3]));
  const eps = 1e-9 * Math.max(1, ext);
  const same = (a, b) => { for (let c = 0; c < 4; c++) if (Math.abs(P[a + c] - P[b + c]) > eps) return false; return true; };
  const clamped = (K, deg, count) => K[0] === K[deg] && K[count] === K[count + deg];
  let closedU = clamped(U, p, nu) && nu > 2, closedV = clamped(V, q, nv) && nv > 2;
  for (let j = 0; closedU && j < nv; j++) if (!same(j * 4, ((nu - 1) * nv + j) * 4)) closedU = false;
  for (let i = 0; closedV && i < nu; i++) if (!same(i * nv * 4, (i * nv + nv - 1) * 4)) closedV = false;
  const wrap = (t, a, b, closed) => {
    if (t >= a && t <= b) return t;
    if (!closed) return t < a ? a : b;
    const per = b - a;
    return a + ((((t - a) % per) + per) % per);
  };
  const d = (u, v) => {
    const uu = wrap(u, u0, u1, closedU), vv = wrap(v, v0, v1, closedV);
    const su = span(U, p, nu, uu), sv = span(V, q, nv, vv);
    basis(U, p, su, uu, Nu, Du, L, R);
    basis(V, q, sv, vv, Nv, Dv, L, R);
    let x = 0, y = 0, z = 0, w = 0, xu = 0, yu = 0, zu = 0, wu = 0, xv = 0, yv = 0, zv = 0, wv = 0;
    for (let a = 0; a <= p; a++) {
      let tx = 0, ty = 0, tz = 0, tw = 0, vx = 0, vy = 0, vz = 0, vw = 0;
      let o = ((su - p + a) * nv + sv - q) * 4;
      for (let b = 0; b <= q; b++, o += 4) {
        const n = Nv[b], m = Dv[b];
        tx += n * P[o]; ty += n * P[o + 1]; tz += n * P[o + 2]; tw += n * P[o + 3];
        vx += m * P[o]; vy += m * P[o + 1]; vz += m * P[o + 2]; vw += m * P[o + 3];
      }
      const n = Nu[a], m = Du[a];
      x += n * tx; y += n * ty; z += n * tz; w += n * tw;
      xu += m * tx; yu += m * ty; zu += m * tz; wu += m * tw;
      xv += n * vx; yv += n * vy; zv += n * vz; wv += n * vw;
    }
    const cx = x / w, cy = y / w, cz = z / w;
    out[0] = cx; out[1] = cy; out[2] = cz;
    out[3] = (xu - wu * cx) / w; out[4] = (yu - wu * cy) / w; out[5] = (zu - wu * cz) / w;
    out[6] = (xv - wv * cx) / w; out[7] = (yv - wv * cy) / w; out[8] = (zv - wv * cz) / w;
    return out;
  };
  const breaksOf = (K, deg, count) => { const b = [K[deg]]; for (let i = deg + 1; i <= count; i++) if (K[i] > b[b.length - 1]) b.push(K[i]); return b; };
  return {
    kind: rational ? 'rational_spline' : 'spline', d, degU: p, degV: q,
    domU: [u0, u1], domV: [v0, v1], periodU: closedU ? u1 - u0 : 0, periodV: closedV ? v1 - v0 : 0,
    breaksU: breaksOf(U, p, nu), breaksV: breaksOf(V, q, nv),
  };
}

// ---------------------------------------------------------------- analytic frames

function frameOf(f) {
  const x = f.x_axis, y = f.y_axis;
  return { o: f.origin, x, y, z: cross(x, y) };
}
const out3 = (F, a, b, c) => [F.o[0] + a * F.x[0] + b * F.y[0] + c * F.z[0], F.o[1] + a * F.x[1] + b * F.y[1] + c * F.z[1], F.o[2] + a * F.x[2] + b * F.y[2] + c * F.z[2]];
const vec3 = (F, a, b, c) => [a * F.x[0] + b * F.y[0] + c * F.z[0], a * F.x[1] + b * F.y[1] + c * F.z[1], a * F.x[2] + b * F.y[2] + c * F.z[2]];
export const local = (F, p) => { const d = sub(p, F.o); return [dot(d, F.x), dot(d, F.y), dot(d, F.z)]; };

// ---------------------------------------------------------------- curves

export function curveEval(c, depth = 0) {
  if (depth > 16) fail('ccsc.err.depth');
  const six = new Float64Array(6);
  const set = (p, v) => { six[0] = p[0]; six[1] = p[1]; six[2] = p[2]; six[3] = v[0]; six[4] = v[1]; six[5] = v[2]; return six; };
  let base;
  switch (c.kind) {
    case 'line': { const v = sub(c.end, c.start); base = { domain: null, period: 0, d: (t) => set([c.start[0] + t * v[0], c.start[1] + t * v[1], c.start[2] + t * v[2]], v) }; break; }
    case 'circle': case 'ellipse': {
      const F = frameOf(c.frame), a = c.kind === 'circle' ? c.radius : c.radii[0], b = c.kind === 'circle' ? c.radius : c.radii[1];
      base = { domain: null, period: TAU, d: (t) => { const cs = Math.cos(t), sn = Math.sin(t); return set(out3(F, a * cs, b * sn, 0), vec3(F, -a * sn, b * cs, 0)); } };
      break;
    }
    case 'polyline': {
      const P = c.points, n = P.length - 1;
      base = { domain: [0, n], period: 0, breaks: P.map((_, i) => i), d: (t) => { const tt = Math.max(0, Math.min(n, t)), i = Math.min(n - 1, Math.floor(tt)), f = tt - i; const v = sub(P[i + 1], P[i]); return set(add(P[i], mul(v, f)), v); } };
      break;
    }
    case 'spline': base = { period: 0, ...splineCurve(c.knots, c.points, false, 3) }; break;
    case 'rational_spline': base = { period: 0, ...splineCurve(c.knots, c.homogeneous, true, 3) }; break;
    case 'surface_intersection': base = intersectionCurve(c, depth + 1); break;
    default: fail('ccsc.err.curve_kind', { kind: String(c.kind).slice(0, 40) });
  }
  base.kind = c.kind;
  base.at = (t) => { const r = base.d(t); return [r[0], r[1], r[2]]; };
  return base;
}

/** The intersection of two surfaces traced from a leader: the point of both surfaces in the plane through the leader's point
 *  at t, normal to the leader there (Newton on the four surface parameters, started from the leader's point). */
function intersectionCurve(c, depth) {
  const lead = curveEval(c.leader, depth), A = surfaceEval(c.surfaces[0], depth), B = surfaceEval(c.surfaces[1], depth);
  const six = new Float64Array(6);
  let warm = null;   // the last answer, a start for a near t
  const solve = (t) => {
    const L = lead.d(t), P = [L[0], L[1], L[2]], T = unit([L[3], L[4], L[5]]);
    let uv;
    if (warm && dist(warm.p, P) < 1e-1 * (1 + len([L[3], L[4], L[5]]))) uv = warm.uv.slice();
    else { const a = A.project(P), b = B.project(P); uv = [a.u, a.v, b.u, b.v]; }
    let p = P, err = Infinity;
    for (let it = 0; it < 40; it++) {
      const a = Float64Array.from(A.d(uv[0], uv[1])), b = B.d(uv[2], uv[3]);
      const F = [a[0] - b[0], a[1] - b[1], a[2] - b[2], (a[0] - P[0]) * T[0] + (a[1] - P[1]) * T[1] + (a[2] - P[2]) * T[2]];
      err = Math.hypot(F[0], F[1], F[2], F[3]);
      p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      if (err < 1e-10) break;
      const J = [[a[3], a[6], -b[3], -b[6]], [a[4], a[7], -b[4], -b[7]], [a[5], a[8], -b[5], -b[8]],
        [a[3] * T[0] + a[4] * T[1] + a[5] * T[2], a[6] * T[0] + a[7] * T[1] + a[8] * T[2], 0, 0]];
      const x = solveN(J, F);
      if (!x) break;
      for (let k = 0; k < 4; k++) uv[k] -= x[k];
    }
    if (!(err < Math.max(1e-6, (c.tolerance || 0)))) fail('ccsc.err.intersection', { off: Number(err.toPrecision(3)) });
    warm = { p, uv };
    return p;
  };
  const d = (t) => {
    const p = solve(t);
    const dom = lead.domain || [t - 1, t + 1], h = 1e-6 * Math.max(1e-9, dom[1] - dom[0]);
    const t0 = Math.max(dom[0], t - h), t1 = Math.min(dom[1], t + h);
    const a = solve(t0), b = solve(t1);
    six.set(p, 0);
    for (let k = 0; k < 3; k++) six[3 + k] = (b[k] - a[k]) / (t1 - t0 || 1);
    return six;
  };
  return { domain: lead.domain, period: lead.period, breaks: lead.breaks, d, surfaces: [A, B] };
}

/** Solve J x = F (n ≤ 4, partial pivoting); null when singular. */
function solveN(J, F) {
  const n = F.length, M = J.map((r, i) => [...r, F[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}

export function pcurveEval(c) {
  const rat = c.kind === 'rational_spline';
  if (!rat && c.kind !== 'spline') fail('ccsc.err.curve_kind', { kind: String(c.kind).slice(0, 40) });
  const s = splineCurve(c.knots, rat ? c.homogeneous : c.points, rat, 2);
  return { domain: s.domain, at: (t) => { const r = s.d(t); return [r[0], r[1]]; } };
}

// ---------------------------------------------------------------- surfaces

export function surfaceEval(s, depth = 0) {
  if (depth > 16) fail('ccsc.err.depth');
  const nine = new Float64Array(9);
  const set = (p, du, dv) => { for (let k = 0; k < 3; k++) { nine[k] = p[k]; nine[3 + k] = du[k]; nine[6 + k] = dv[k]; } return nine; };
  let S;
  switch (s.kind) {
    case 'plane': case 'plane_through': {
      const o = s.origin, a = s.kind === 'plane' ? s.u_axis : sub(s.u_point, o), b = s.kind === 'plane' ? s.v_axis : sub(s.v_point, o);
      S = { periodU: 0, periodV: 0, planar: true, normalDir: unit(cross(a, b)),
        d: (u, v) => set([o[0] + u * a[0] + v * b[0], o[1] + u * a[1] + v * b[1], o[2] + u * a[2] + v * b[2]], a, b),
        project: (p) => {
          const w = sub(p, o), aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), det = aa * bb - ab * ab;
          const u = (dot(w, a) * bb - dot(w, b) * ab) / det, v = (dot(w, b) * aa - dot(w, a) * ab) / det;
          return { u, v, dist: dist(p, [o[0] + u * a[0] + v * b[0], o[1] + u * a[1] + v * b[1], o[2] + u * a[2] + v * b[2]]) };
        } };
      if (!(len(cross(a, b)) > 0)) fail('ccsc.err.bad_surface');
      break;
    }
    case 'cylinder': case 'cone': {
      const F = frameOf(s.frame), cone = s.kind === 'cone';
      const r0 = cone ? s.radius_at_origin : s.radius, k = cone ? Math.tan(s.half_angle) : 0;
      S = { periodU: TAU, periodV: 0,
        d: (u, v) => { const r = r0 + v * k, c = Math.cos(u), n = Math.sin(u); return set(out3(F, r * c, r * n, v), vec3(F, -r * n, r * c, 0), vec3(F, k * c, k * n, 1)); },
        project: (p, u0) => {
          const [x, y, z] = local(F, p), rr = Math.hypot(x, y);
          let u = Math.atan2(y, x);
          if (u0 !== undefined) u += TAU * Math.round((u0 - u) / TAU);
          const v = cone ? (z + k * (rr - r0)) / (1 + k * k) : z;
          return { u, v, dist: Math.abs(rr - r0 - k * z) / Math.sqrt(1 + k * k) };
        } };
      break;
    }
    case 'sphere': {
      const F = frameOf(s.frame), r = s.radius;
      S = { periodU: TAU, periodV: 0, domV: [-Math.PI / 2, Math.PI / 2],
        d: (u, v) => { const c = Math.cos(u), n = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v); return set(out3(F, r * cv * c, r * cv * n, r * sv), vec3(F, -r * cv * n, r * cv * c, 0), vec3(F, -r * sv * c, -r * sv * n, r * cv)); },
        project: (p, u0) => {
          const [x, y, z] = local(F, p);
          let u = Math.atan2(y, x);
          if (u0 !== undefined) u += TAU * Math.round((u0 - u) / TAU);
          return { u, v: Math.atan2(z, Math.hypot(x, y)), dist: Math.abs(Math.hypot(x, y, z) - r) };
        } };
      break;
    }
    case 'torus': {
      const F = frameOf(s.frame), R = s.major_radius, r = s.minor_radius, w0 = s.tube_start || 0;
      S = { periodU: TAU, periodV: TAU,
        d: (u, v) => { const c = Math.cos(u), n = Math.sin(u), w = v + w0, cv = Math.cos(w), sv = Math.sin(w), q = R + r * cv; return set(out3(F, q * c, q * n, r * sv), vec3(F, -q * n, q * c, 0), vec3(F, -r * sv * c, -r * sv * n, r * cv)); },
        project: (p, u0, v0) => {
          const [x, y, z] = local(F, p), q = Math.hypot(x, y) - R;
          let u = Math.atan2(y, x), v = Math.atan2(z, q) - w0;
          if (u0 !== undefined) u += TAU * Math.round((u0 - u) / TAU);
          if (v0 !== undefined) v += TAU * Math.round((v0 - v) / TAU);
          return { u, v, dist: Math.abs(Math.hypot(q, z) - r) };
        } };
      break;
    }
    case 'spline': S = splineSurface(s.u_knots, s.v_knots, s.points, false); break;
    case 'rational_spline': S = splineSurface(s.u_knots, s.v_knots, s.homogeneous, true); break;
    case 'placed_revolution': S = placedRevolution(s, depth + 1); break;
    default: fail('ccsc.err.surface_kind', { kind: String(s.kind).slice(0, 40) });
  }
  if (!S.kind) S.kind = s.kind;
  S.at = (u, v) => { const r = S.d(u, v); return [r[0], r[1], r[2]]; };
  if (!S.project) S.project = numericProject(S);
  return S;
}

function placedRevolution(s, depth) {
  const prof = curveEval(s.profile, depth), o = s.origin, k = unit(s.axis), M = s.matrix, fwd = s.forward !== false;
  const rot = (v, c, n) => { const kv = cross(k, v), kk = dot(k, v) * (1 - c); return [v[0] * c + kv[0] * n + k[0] * kk, v[1] * c + kv[1] * n + k[1] * kk, v[2] * c + kv[2] * n + k[2] * kk]; };
  const mv = (v) => [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]];
  const nine = new Float64Array(9);
  const dom = prof.domain || (prof.period ? [0, TAU] : null);
  return {
    kind: 'placed_revolution', periodU: fwd ? 0 : TAU, periodV: fwd ? TAU : 0, domU: fwd ? dom : null, domV: fwd ? null : dom,
    d: (u, v) => {
      const sp = fwd ? u : v, ang = fwd ? v : u;
      const r = prof.d(sp), P = [r[0] - o[0], r[1] - o[1], r[2] - o[2]], T = [r[3], r[4], r[5]];
      const c = Math.cos(ang), n = Math.sin(ang);
      const q = rot(P, c, n), W = add(o, q);
      const p = mv(W), ds = mv(rot(T, c, n)), da = mv(cross(k, q));
      p[0] += M[3][0]; p[1] += M[3][1]; p[2] += M[3][2];
      for (let i = 0; i < 3; i++) { nine[i] = p[i]; nine[3 + i] = fwd ? ds[i] : da[i]; nine[6 + i] = fwd ? da[i] : ds[i]; }
      return nine;
    },
  };
}

/** Closest point by a coarse grid of seeds (kept) and damped Newton (Gauss-Newton on u, v). */
function numericProject(S) {
  let grid = null;
  const seeds = () => {
    if (grid) return grid;
    const range = (br, dom, period) => {
      if (br && br.length > 1) { const out = []; const per = Math.max(2, Math.ceil(24 / (br.length - 1))); for (let i = 0; i + 1 < br.length; i++) for (let k = 0; k < per; k++) out.push(br[i] + (br[i + 1] - br[i]) * k / per); out.push(br[br.length - 1]); return out; }
      const [a, b] = dom || (period ? [0, period] : [-1, 1]);
      return Array.from({ length: 25 }, (_, i) => a + (b - a) * i / 24);
    };
    const us = range(S.breaksU, S.domU, S.periodU), vs = range(S.breaksV, S.domV, S.periodV);
    grid = [];
    for (const u of us) for (const v of vs) { const p = S.d(u, v); grid.push([u, v, p[0], p[1], p[2]]); }
    return grid;
  };
  const newton = (p, u, v) => {
    let r = S.d(u, v), best = Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    for (let it = 0; it < 30 && best > 1e-11; it++) {
      const ex = r[0] - p[0], ey = r[1] - p[1], ez = r[2] - p[2];
      const a = r[3] * r[3] + r[4] * r[4] + r[5] * r[5], b = r[3] * r[6] + r[4] * r[7] + r[5] * r[8], c = r[6] * r[6] + r[7] * r[7] + r[8] * r[8];
      const g = r[3] * ex + r[4] * ey + r[5] * ez, h = r[6] * ex + r[7] * ey + r[8] * ez;
      const det = a * c - b * b;
      let du, dv;
      if (Math.abs(det) > 1e-14 * (a * c + 1e-300)) { du = -(g * c - h * b) / det; dv = -(h * a - g * b) / det; }
      else { du = a > 0 ? -g / a : 0; dv = c > 0 ? -h / c : 0; }
      let step = 1, moved = false;
      for (let k = 0; k < 8; k++, step /= 2) {
        let nu = u + du * step, nv = v + dv * step;
        if (S.domU && !S.periodU) nu = Math.max(S.domU[0], Math.min(S.domU[1], nu));
        if (S.domV && !S.periodV) nv = Math.max(S.domV[0], Math.min(S.domV[1], nv));
        const q = S.d(nu, nv), e = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        if (e < best) { const gain = best - e; u = nu; v = nv; best = e; r = q; moved = gain > 1e-13 * (1 + e); break; }
      }
      if (!moved) break;
      r = S.d(u, v);
    }
    return { u, v, dist: best };
  };
  return (p, u0, v0) => {
    if (u0 !== undefined && v0 !== undefined) return newton(p, u0, v0);
    const g = seeds();
    const near = g.map((s) => [(s[2] - p[0]) ** 2 + (s[3] - p[1]) ** 2 + (s[4] - p[2]) ** 2, s]).sort((a, b) => a[0] - b[0]).slice(0, 4);
    let best = null;
    for (const [, s] of near) { const r = newton(p, s[0], s[1]); if (!best || r.dist < best.dist) best = r; if (r.dist < 1e-9) break; }
    return best;
  };
}
