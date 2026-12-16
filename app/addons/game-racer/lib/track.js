/* SPDX-License-Identifier: Apache-2.0 */
/**
 * track.js — the circuit of Blueprint Racer: a closed outline of an open drawing, as a smooth centerline in metres with a width.
 * No DOM (bin/test-racer.mjs runs it in Node).
 *
 * What counts as the track, in this order:
 *   1. the longest polyline or circle on the layer RACE-LINE (the way you drew it is the way you drive; its first point is the start line)
 *   2. otherwise the biggest closed outline in the drawing on any other layer that is on and not frozen (a polyline or a circle)
 * Corners are rounded for you (two passes of corner cutting), then the line is cut into even steps. The longest side of the outline
 * plays as LONG_SIDE metres, whatever units the drawing uses; `unit` is the number of drawing units in one metre of the game.
 * Everything else in the drawing is ignored by the track, so a drawing full of other things still works.
 *
 * Coordinates are metres with the lower left of the outline at 0, 0 and y up, as in the drawing. A heading is an angle in radians,
 * counter-clockwise from +x. "Lateral" is the signed distance from the centerline, positive to the LEFT of the way you drive.
 */

export const LONG_SIDE = 420;         // metres: the longest side of the outline
export const STEP = 4;                // metres between centerline samples
export const BARRIER = 6;             // metres of grass between the paved edge and the barrier
export const LAYERS = { line: 'RACE-LINE', edge: 'RACE-EDGE', path: 'RACE-PATH', sheet: 'RACE-SHEET', sheetPlan: 'RACE-SHEET-PLAN', sheetPaths: 'RACE-SHEET-PATHS', sheetMarks: 'RACE-SHEET-MARKS' };
const OWN = new Set(Object.values(LAYERS));

/** A small seeded random generator: the same seed, the same race (the tests rely on it). */
export function rng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The points of the arc a polyline's bulge makes from p0 to p1 (p0 not included, p1 included). bulge = tan(sweep / 4). */
export function bulgeArc(p0, p1, b) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, d = Math.hypot(dx, dy);
  if (!(Math.abs(b) > 1e-9) || d < 1e-12) return [{ x: p1.x, y: p1.y }];
  const sweep = 4 * Math.atan(b), r = d / (2 * Math.sin(Math.abs(sweep) / 2));
  const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
  const off = r * Math.cos(sweep / 2) * Math.sign(b);
  const ccx = mx - (dy / d) * off, ccy = my + (dx / d) * off;
  const a0 = Math.atan2(p0.y - ccy, p0.x - ccx);
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 12)));
  const out = [];
  for (let i = 1; i < n; i++) { const a = a0 + (sweep * i) / n; out.push({ x: ccx + r * Math.cos(a), y: ccy + r * Math.sin(a) }); }
  out.push({ x: p1.x, y: p1.y });
  return out;
}

/** The outline an entity stands for as a closed ring of points (drawing units), or null when it is not one. */
export function ringOf(e) {
  if (!e || typeof e !== 'object') return null;
  if (e.type === 'poly' && Array.isArray(e.pts) && e.pts.length > 1) {
    const n = e.pts.length, pts = [{ x: e.pts[0].x, y: e.pts[0].y, z: e.pts[0].z }];
    // an open polyline is closed with a straight line back; the bulge of its last point only counts when it is closed
    const last = e.closed ? n : n - 1;
    for (let i = 0; i < last; i++) { const p0 = e.pts[i], p1 = e.pts[(i + 1) % n]; for (const q of bulgeArc(p0, p1, p0.b || 0)) pts.push({ ...q, z: Number.isFinite(p1.z) && Number.isFinite(p0.z) ? p0.z + (p1.z - p0.z) * 0.5 : p1.z }); }
    if (e.closed) pts.pop();   // the walk came back to the first point
    return dedupe(pts);
  }
  if (e.type === 'circle' && e.r > 0) {
    const pts = [], n = 32;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push({ x: e.cx + e.r * Math.cos(a), y: e.cy + e.r * Math.sin(a) }); }
    return pts;
  }
  return null;
}

function dedupe(pts) {
  const out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-9) out.push(p); }
  while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= 1e-9) out.pop();
  return out;
}

const ringLength = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += Math.hypot(b.x - a.x, b.y - a.y); } return s; };
const bbox = (r) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of r) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } return { x0, y0, x1, y1 }; };

/** One pass of corner cutting on a closed ring. */
function chaikin(r) {
  const out = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const z = (u) => (Number.isFinite(a.z) && Number.isFinite(b.z) ? a.z * (1 - u) + b.z * u : undefined);
    out.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y, z: z(0.25) }, { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y, z: z(0.75) });
  }
  return out;
}

const wrapA = (a) => { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; };
export const angleDiff = (a, b) => wrapA(a - b);

/**
 * buildTrack(entities, { layers, width }) → the circuit, or null when the drawing holds no outline to race on.
 *   layers: the drawing's layer table (a Map name → {on, frozen}); a layer that is off or frozen is left out.
 *   width: the paved width in metres (default 12).
 * The result: { n, ds, length, x[], y[], z[] (metres up), g[] (grade), hasZ, a[], k[], nx[], ny[], hw, width, height, unit, minX, minY, fromLayer, toDrawing(x, y), fromDrawing(x, y) }.
 */
export function buildTrack(entities, { layers = null, width = 12 } = {}) {
  const shown = (name) => { const l = layers && layers.get ? layers.get(name) : null; return !(l && (l.on === false || l.frozen)); };
  let best = null, bestScore = -1, fromLayer = false;
  for (const e of entities || []) {
    if (!e || !shown(e.layer)) continue;
    const own = e.layer === LAYERS.line;
    if (!own && OWN.has(e.layer)) continue;
    const ring = ringOf(e);
    if (!ring || ring.length < 3 || ring.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const bb = bbox(ring), score = (own ? 1e18 : 0) + (bb.x1 - bb.x0) * (bb.y1 - bb.y0) + ringLength(ring) * 1e-6;
    if (score > bestScore) { best = ring; bestScore = score; fromLayer = own; }
  }
  if (!best) return null;
  const bb = bbox(best), long = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0);
  if (!(long > 0)) return null;
  const unit = long / LONG_SIDE;
  const hasZ = best.every((p) => Number.isFinite(p.z)) && Math.max(...best.map((p) => p.z)) - Math.min(...best.map((p) => p.z)) > 0.01 * long;
  let ring = best.map((p) => ({ x: (p.x - bb.x0) / unit, y: (p.y - bb.y0) / unit, z: hasZ ? p.z / unit : 0 }));
  if (ring.length < 400) { ring = chaikin(ring); ring = chaikin(ring); }
  // the first point of the drawn ring is the start line: keep it first after the cutting (the first cut point sits just after it)
  const L = ringLength(ring);
  if (!(L > 100)) return null;
  const n = Math.max(24, Math.round(L / STEP)), ds = L / n;
  // cumulative length, then even steps
  const cum = [0]; for (let i = 0; i < ring.length; i++) cum.push(cum[i] + Math.hypot(ring[(i + 1) % ring.length].x - ring[i].x, ring[(i + 1) % ring.length].y - ring[i].y));
  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (j < ring.length - 1 && cum[j + 1] < s) j++;
    const a = ring[j], b = ring[(j + 1) % ring.length], seg = cum[j + 1] - cum[j], t = seg > 0 ? (s - cum[j]) / seg : 0;
    X[i] = a.x + (b.x - a.x) * t; Y[i] = a.y + (b.y - a.y) * t; Z[i] = (a.z || 0) + ((b.z || 0) - (a.z || 0)) * t;
  }
  const A = new Float64Array(n), K = new Float64Array(n), NX = new Float64Array(n), NY = new Float64Array(n);
  for (let i = 0; i < n; i++) { const p = (i + n - 1) % n, q = (i + 1) % n; A[i] = Math.atan2(Y[q] - Y[p], X[q] - X[p]); NX[i] = -Math.sin(A[i]); NY[i] = Math.cos(A[i]); }
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) raw[i] = angleDiff(A[(i + 1) % n], A[(i + n - 1) % n]) / (2 * ds);
  for (let i = 0; i < n; i++) K[i] = (raw[(i + n - 1) % n] + 2 * raw[i] + raw[(i + 1) % n]) / 4;   // left turns are positive
  // smooth the height (a drawn polyline's heights are corner points) and take the grade, rise over run, positive uphill
  if (hasZ) for (let pass = 0; pass < 3; pass++) { const c = Float64Array.from(Z); for (let i = 0; i < n; i++) Z[i] = (c[(i + n - 1) % n] + 2 * c[i] + c[(i + 1) % n]) / 4; }
  const G = new Float64Array(n);
  for (let i = 0; i < n; i++) G[i] = hasZ ? (Z[(i + 1) % n] - Z[(i + n - 1) % n]) / (2 * ds) : 0;
  const hw = Math.max(3, width / 2);
  const tr = {
    n, ds, length: L, x: X, y: Y, z: Z, g: G, hasZ, a: A, k: K, nx: NX, ny: NY, hw, width: (bb.x1 - bb.x0) / unit, height: (bb.y1 - bb.y0) / unit,
    unit, minX: bb.x0, minY: bb.y0, fromLayer,
    toDrawing: (x, y) => ({ x: x * unit + bb.x0, y: y * unit + bb.y0 }),
    fromDrawing: (x, y) => ({ x: (x - bb.x0) / unit, y: (y - bb.y0) / unit }),
  };
  return tr;
}

const wrapI = (tr, i) => ((i % tr.n) + tr.n) % tr.n;

/** The point on the track at distance s along it (wraps), `lat` metres to the left of the centerline. → { x, y, a, k, i } */
export function pointAt(tr, s, lat = 0) {
  const f = ((s % tr.length) + tr.length) % tr.length / tr.ds, i = Math.floor(f) % tr.n, t = f - Math.floor(f), j = (i + 1) % tr.n;
  const x = tr.x[i] + (tr.x[j] - tr.x[i]) * t, y = tr.y[i] + (tr.y[j] - tr.y[i]) * t;
  const a = tr.a[i] + angleDiff(tr.a[j], tr.a[i]) * t, k = tr.k[i] + (tr.k[j] - tr.k[i]) * t;
  return { x: x - Math.sin(a) * lat, y: y + Math.cos(a) * lat, z: tr.z[i] + (tr.z[j] - tr.z[i]) * t, a, k, i };
}

/**
 * Where a point is on the track: { i, t, s, lat, dist }. `hint` (a sample index) limits the search to the stretch round it, which is
 * what keeps a lap in one piece where the circuit crosses itself; without one every sample is looked at.
 */
export function nearest(tr, x, y, hint = -1, reach = 14) {
  let bi = -1, bt = 0, bd = Infinity, blat = 0;
  const probe = (i) => {
    i = wrapI(tr, i);
    const j = (i + 1) % tr.n, ex = tr.x[j] - tr.x[i], ey = tr.y[j] - tr.y[i], el = ex * ex + ey * ey;
    let t = el > 0 ? ((x - tr.x[i]) * ex + (y - tr.y[i]) * ey) / el : 0; t = Math.max(0, Math.min(1, t));
    const px = tr.x[i] + ex * t, py = tr.y[i] + ey * t, dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; bi = i; bt = t; blat = Math.sqrt(el) > 0 ? (ex * dy - ey * dx) / Math.sqrt(el) : 0; }
  };
  if (hint >= 0) for (let o = -reach; o <= reach; o++) probe(hint + o); else for (let i = 0; i < tr.n; i++) probe(i);
  return { i: bi, t: bt, s: (bi + bt) * tr.ds, lat: blat, dist: bd };
}

/** The sharpest |curvature| (1 / radius) in the stretch from s to s + dist. */
export function curvAhead(tr, s, dist) {
  let m = 0;
  for (let d = 0; d <= dist; d += tr.ds) m = Math.max(m, Math.abs(tr.k[Math.floor((((s + d) % tr.length) + tr.length) % tr.length / tr.ds) % tr.n]));
  return m;
}

/** The edges of the paved road (and of the barrier with `out`) as two closed rings of points in metres. */
export function edges(tr, out = 0) {
  const L = [], R = [], h = tr.hw + out;
  for (let i = 0; i < tr.n; i++) { L.push({ x: tr.x[i] + tr.nx[i] * h, y: tr.y[i] + tr.ny[i] * h }); R.push({ x: tr.x[i] - tr.nx[i] * h, y: tr.y[i] - tr.ny[i] * h }); }
  return { left: L, right: R };
}

/** The corners worth a number on a sheet: where the bend peaks, at least 40 m apart. → [{ s, k, x, y, dir }] in driving order. */
export function corners(tr, minK = 0.006) {
  const found = [];
  for (let i = 0; i < tr.n; i++) {
    const k = Math.abs(tr.k[i]); if (k < minK) continue;
    let peak = true; for (let o = -6; o <= 6; o++) if (Math.abs(tr.k[wrapI(tr, i + o)]) > k + 1e-12) { peak = false; break; }
    if (peak) found.push({ s: i * tr.ds, k: tr.k[i], x: tr.x[i], y: tr.y[i], dir: tr.k[i] > 0 ? 'left' : 'right' });
  }
  const out = [];
  for (const c of found) { const q = out[out.length - 1]; if (q && c.s - q.s < 40) { if (Math.abs(c.k) > Math.abs(q.k)) out[out.length - 1] = c; } else out.push(c); }
  if (out.length > 1 && out[0].s + tr.length - out[out.length - 1].s < 40) { if (Math.abs(out[0].k) > Math.abs(out[out.length - 1].k)) out.pop(); else out.shift(); }
  return out;
}
