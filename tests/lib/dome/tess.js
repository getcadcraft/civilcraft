/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tess.js — any piece of the dome as a closed, outward-wound triangle mesh (0.12 DOME.7, lane hosts-finish). DOM-free. Written once, used by every host
 * that has no revolve of its own (ModelCraft's display bodies) and by the panel's 3D preview.
 *
 *   tessPiece(piece, { segments = 48 }) → { positions: [x, y, z, …], indices: [a, b, c, …] }   millimetres, the dome's axes
 *   tessElement(element, opts)          → one mesh of all its pieces (welded inside a piece, not between pieces)
 *   tessElements(elements, { maxTriangles, segments, skip }) → { items: [{ key, name, group, color, alpha, mesh }], triangles, segments, skipped: [keys] }
 *   meshStats(mesh)                     → { volume, area, open, triangles }   open = edges not met once in each direction (0 = watertight)
 *   triangulate(outline, holes)         → index triples into [...outline, ...holes[0], …] (ear clipping, holes bridged)
 *
 * What each kind becomes: `rev` (a profile [r, z] turned about the axis from a0 to a1; vertices on the axis are shared, a part turn gets two flat caps),
 * `ext` (a vertical prism: outline counter-clockwise, holes clockwise, top and bottom triangulated), `mesh` (as is), `bar` (a tube of 8 sides along the
 * centre line, parallel-transported frames, flat ends; a closed bar is joined to itself). A polygon turned or extruded is a polygon: at 48 segments a
 * round figure is 0.3 % small in volume (sin(x)/x), exactly the polygon's own volume; the test compares it against Pappus and the engine's quantities.
 */
const TAU = Math.PI * 2;
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Twice the signed area of a polygon (counter-clockwise positive). */
const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s; };

/** Ear clipping of a simple polygon, with holes joined to it by bridges. Returns triples of indices into [...outline, ...holes…]; outline counter-clockwise, holes clockwise (a wrong turn is corrected). */
export function triangulate(outline, holes = []) {
  const pts = outline.map((p) => [p[0], p[1]]);
  let ring = pts.map((_, i) => i);
  if (area2(pts) < 0) ring.reverse();
  const hs = [];
  for (const h of holes) { const base = pts.length; for (const p of h) pts.push([p[0], p[1]]); const idx = h.map((_, i) => base + i); if (area2(h) > 0) idx.reverse(); hs.push(idx); }
  const P = (i) => pts[i];
  // bridge each hole (the one whose rightmost point is furthest right first) to a vertex of the ring that sees it
  hs.sort((a, b) => Math.max(...b.map((i) => P(i)[0])) - Math.max(...a.map((i) => P(i)[0])));
  const onSeg = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-9 * (1 + Math.hypot(b[0] - a[0], b[1] - a[1]));
  const crossesSeg = (p, q, a, b) => {   // proper intersection of segments pq and ab (shared end points do not count)
    const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
    const d1 = d(p, q, a), d2 = d(p, q, b), d3 = d(a, b, p), d4 = d(a, b, q);
    return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
  };
  for (const h of hs) {
    let mi = 0;
    for (let i = 1; i < h.length; i++) if (P(h[i])[0] > P(h[mi])[0]) mi = i;
    const m = P(h[mi]);
    const cand = ring.map((v, k) => ({ v, k, d: Math.hypot(P(v)[0] - m[0], P(v)[1] - m[1]) })).sort((a, b) => a.d - b.d);
    let pick = null;
    for (const c of cand) {   // the nearest ring vertex whose segment to m crosses no edge of the ring or of any hole
      const q = P(c.v);
      let blocked = false;
      for (let i = 0; i < ring.length && !blocked; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if (a === c.v || b === c.v) continue; if (crossesSeg(m, q, P(a), P(b))) blocked = true; }
      for (const g of hs) { if (blocked) break; for (let i = 0; i < g.length && !blocked; i++) { const a = g[i], b = g[(i + 1) % g.length]; if (crossesSeg(m, q, P(a), P(b))) blocked = true; } }
      if (!blocked) { pick = c; break; }
    }
    if (!pick) pick = cand[0];
    // ... ring[k], hole from mi round to mi, then ring[k] again, then on
    const bridged = [];
    for (let i = 0; i <= h.length; i++) bridged.push(h[(mi + i) % h.length]);
    ring = [...ring.slice(0, pick.k + 1), ...bridged, ring[pick.k], ...ring.slice(pick.k + 1)];
  }
  const tris = [];
  const cr = (a, b, c) => (P(b)[0] - P(a)[0]) * (P(c)[1] - P(a)[1]) - (P(b)[1] - P(a)[1]) * (P(c)[0] - P(a)[0]);
  const inside = (a, b, c, p) => {
    const A = P(a), B = P(b), C = P(c), Q = P(p);
    if ((Q[0] === A[0] && Q[1] === A[1]) || (Q[0] === B[0] && Q[1] === B[1]) || (Q[0] === C[0] && Q[1] === C[1])) return false;
    const d = (u, v) => (v[0] - u[0]) * (Q[1] - u[1]) - (v[1] - u[1]) * (Q[0] - u[0]);
    return d(A, B) >= -1e-12 && d(B, C) >= -1e-12 && d(C, A) >= -1e-12;
  };
  let guard = ring.length * ring.length + 10;
  while (ring.length > 3 && guard-- > 0) {
    let cut = -1, best = -1, bestArea = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length], ar = cr(a, b, c);
      if (ar <= 1e-12) { if (Math.abs(ar) < bestArea && ar > -1e-9) { bestArea = Math.abs(ar); best = i; } continue; }   // a reflex or flat corner is no ear; a flat one may be dropped at the end
      let ear = true;
      for (let k = 0; k < ring.length && ear; k++) { const v = ring[k]; if (v === a || v === b || v === c) continue; if (inside(a, b, c, v)) ear = false; }
      if (ear) { cut = i; break; }
    }
    if (cut < 0) { cut = best >= 0 ? best : 0; const a = ring[(cut + ring.length - 1) % ring.length], b = ring[cut], c = ring[(cut + 1) % ring.length]; if (cr(a, b, c) > 1e-12) tris.push([a, b, c]); ring.splice(cut, 1); continue; }
    const a = ring[(cut + ring.length - 1) % ring.length], b = ring[cut], c = ring[(cut + 1) % ring.length];
    tris.push([a, b, c]); ring.splice(cut, 1);
  }
  if (ring.length === 3 && cr(ring[0], ring[1], ring[2]) > 1e-12) tris.push([ring[0], ring[1], ring[2]]);
  return tris;
}

class Mesh {
  constructor() { this.positions = []; this.indices = []; this.map = new Map(); }
  vert(x, y, z, key) {
    if (key !== undefined && this.map.has(key)) return this.map.get(key);
    const i = this.positions.length / 3; this.positions.push(x, y, z); if (key !== undefined) this.map.set(key, i); return i;
  }
  tri(a, b, c) { if (a !== b && b !== c && a !== c) this.indices.push(a, b, c); }
  out() { return { positions: this.positions, indices: this.indices }; }
}

/** The signed volume of a mesh, its area, and how many edges are not met once in each direction. */
export function meshStats(mesh) {
  const P = mesh.positions, I = mesh.indices;
  let vol = 0, area = 0;
  const E = new Map();
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k], b = I[k + 1], c = I[k + 2];
    const px = P[3 * a], py = P[3 * a + 1], pz = P[3 * a + 2], qx = P[3 * b], qy = P[3 * b + 1], qz = P[3 * b + 2], rx = P[3 * c], ry = P[3 * c + 1], rz = P[3 * c + 2];
    vol += (px * (qy * rz - qz * ry) + py * (qz * rx - qx * rz) + pz * (qx * ry - qy * rx)) / 6;
    const ux = qx - px, uy = qy - py, uz = qz - pz, vx = rx - px, vy = ry - py, vz = rz - pz;
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    for (const [x, y] of [[a, b], [b, c], [c, a]]) { const key = x < y ? x * 4294967296 + y : y * 4294967296 + x; E.set(key, (E.get(key) || 0) + (x < y ? 1 : 1000)); }
  }
  let open = 0;
  for (const v of E.values()) if (v !== 1001) open++;
  return { volume: vol, area, open, triangles: I.length / 3 };
}

function flipIf(mesh) {
  if (meshStats(mesh).volume < 0) { const I = mesh.indices; for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } }
  return mesh;
}

function tessRev(pc, segments) {
  const prof = [];
  for (const p of pc.profile || []) { const q = [Math.max(0, p[0]), p[1]]; const l = prof[prof.length - 1]; if (!l || Math.abs(l[0] - q[0]) > 1e-9 || Math.abs(l[1] - q[1]) > 1e-9) prof.push(q); }
  if (prof.length > 1 && Math.abs(prof[0][0] - prof.at(-1)[0]) < 1e-9 && Math.abs(prof[0][1] - prof.at(-1)[1]) < 1e-9) prof.pop();
  const sweep = pc.a1 - pc.a0;
  if (prof.length < 3 || !(sweep > 0)) return { positions: [], indices: [] };
  const full = sweep >= TAU - 1e-9, n = full ? Math.max(3, segments) : Math.max(1, Math.ceil((sweep / TAU) * segments - 1e-9));
  const ox = pc.at ? pc.at[0] : 0, oy = pc.at ? pc.at[1] : 0, M = new Mesh();
  const id = (j, i) => {
    const jj = full && j === n ? 0 : j, r = prof[i][0];
    if (r <= 1e-9) return M.vert(ox, oy, prof[i][1], 'a' + i + '|' + prof[i][1]);
    const a = pc.a0 + (sweep * jj) / n;
    return M.vert(ox + r * Math.cos(a), oy + r * Math.sin(a), prof[i][1], jj + ':' + i);
  };
  const s = area2(prof) > 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < prof.length; i++) {
    const i2 = (i + 1) % prof.length, a = id(j, i), b = id(j + 1, i), c = id(j + 1, i2), d = id(j, i2);
    if (s) { M.tri(a, b, c); M.tri(a, c, d); } else { M.tri(a, c, b); M.tri(a, d, c); }
  }
  if (!full) {
    const tr = triangulate(prof);   // counter-clockwise in (r, z): outward at the start face, reversed at the end face
    for (const [a, b, c] of tr) { M.tri(id(0, a), id(0, b), id(0, c)); M.tri(id(n, a), id(n, c), id(n, b)); }
  }
  return flipIf(M).out();
}

function tessExt(pc) {
  const rings = [pc.outline || [], ...(pc.holes || [])].filter((r) => r.length >= 3);
  if (!rings.length || !(pc.z1 > pc.z0)) return { positions: [], indices: [] };
  const M = new Mesh(), all = [];
  const outline = rings[0], holes = rings.slice(1);
  const oc = area2(outline) < 0 ? outline.slice().reverse() : outline;
  const hc = holes.map((h) => (area2(h) > 0 ? h.slice().reverse() : h));
  for (const r of [oc, ...hc]) for (const p of r) all.push(p);
  const bot = all.map((p, i) => M.vert(p[0], p[1], pc.z0, 'b' + i)), top = all.map((p, i) => M.vert(p[0], p[1], pc.z1, 't' + i));
  let off = 0;
  for (const r of [oc, ...hc]) {
    for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; M.tri(bot[off + i], bot[off + j], top[off + j]); M.tri(bot[off + i], top[off + j], top[off + i]); }
    off += r.length;
  }
  for (const [a, b, c] of triangulate(oc, hc)) { M.tri(top[a], top[b], top[c]); M.tri(bot[a], bot[c], bot[b]); }
  return flipIf(M).out();
}

function tessBar(pc, sides = 8) {
  const path = (pc.path || []).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1], p[2] - a[i - 1][2]) > 1e-9);
  if (path.length > 1 && pc.closed && Math.hypot(path[0][0] - path.at(-1)[0], path[0][1] - path.at(-1)[1], path[0][2] - path.at(-1)[2]) < 1e-9) path.pop();
  const n = path.length, r = (pc.dia || 0) / 2;
  if (n < 2 || !(r > 0)) return { positions: [], indices: [] };
  const closed = !!pc.closed && n >= 3;
  const tan = path.map((p, i) => {
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    return norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  });
  let nrm = Math.abs(tan[0][2]) < 0.9 ? norm3(cross3(tan[0], [0, 0, 1])) : norm3(cross3(tan[0], [1, 0, 0]));
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = tan[i], d = nrm[0] * t[0] + nrm[1] * t[1] + nrm[2] * t[2];
    nrm = norm3([nrm[0] - d * t[0], nrm[1] - d * t[1], nrm[2] - d * t[2]]);
    frames.push([nrm, cross3(t, nrm)]);
  }
  const M = new Mesh(), ring = (i) => { const [u, v] = frames[i], p = path[i], out = []; for (let k = 0; k < sides; k++) { const a = (TAU * k) / sides, c = Math.cos(a) * r, s = Math.sin(a) * r; out.push(M.vert(p[0] + c * u[0] + s * v[0], p[1] + c * u[1] + s * v[1], p[2] + c * u[2] + s * v[2])); } return out; };
  const rings = path.map((_, i) => ring(i));
  let shift = 0;
  if (closed) {   // the transported frame comes back turned a little: join the last ring to the first by the nearest whole step
    const [u0] = frames[0], [ul, vl] = frames[n - 1], t = tan[0];
    const d = nrm[0] * t[0] + nrm[1] * t[1] + nrm[2] * t[2]; let w = norm3([nrm[0] - d * t[0], nrm[1] - d * t[1], nrm[2] - d * t[2]]);
    const ang = Math.atan2(w[0] * (cross3(t, u0)[0]) + w[1] * cross3(t, u0)[1] + w[2] * cross3(t, u0)[2], w[0] * u0[0] + w[1] * u0[1] + w[2] * u0[2]);
    shift = ((Math.round(ang / (TAU / sides)) % sides) + sides) % sides; void ul; void vl;
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const A = rings[i], B = rings[(i + 1) % n], last = closed && i === n - 1;
    for (let k = 0; k < sides; k++) { const k2 = (k + 1) % sides, b0 = B[last ? (k + shift) % sides : k], b1 = B[last ? (k2 + shift) % sides : k2]; M.tri(A[k], A[k2], b1); M.tri(A[k], b1, b0); }   // (u, v, tangent) is right-handed: this order faces outward
  }
  if (!closed) for (const [end, flip] of [[0, true], [n - 1, false]]) {
    const c = path[end], ci = M.vert(c[0], c[1], c[2]), R = rings[end];
    for (let k = 0; k < sides; k++) { const k2 = (k + 1) % sides; if (flip) M.tri(ci, R[k2], R[k]); else M.tri(ci, R[k], R[k2]); }
  }
  return flipIf(M).out();
}

/** One piece (any kind) as a closed triangle mesh in millimetres. `segments` = the steps round a full turn. */
export function tessPiece(pc, { segments = 48 } = {}) {
  if (pc.ext) return tessExt(pc);
  if (pc.mesh) return { positions: Array.from(pc.positions || []), indices: Array.from(pc.indices || []) };
  if (pc.bar) return tessBar(pc);
  return tessRev(pc, segments);
}

/** All the pieces of an element in one mesh. */
export function tessElement(e, opts = {}) {
  const positions = [], indices = [];
  for (const pc of e.pieces || []) {
    const m = tessPiece(pc, opts), base = positions.length / 3;
    for (const v of m.positions) positions.push(v);
    for (const i of m.indices) indices.push(i + base);
  }
  return { positions, indices };
}

/**
 * A display copy of a mesh with about `target` triangles: the vertices are snapped to a grid and each cell becomes one vertex (vertex clustering). A triangle that
 * loses a corner goes; its other two edges meet in opposite directions, so a closed mesh stays closed. For looking at, never for quantities.
 */
export function decimate(mesh, target) {
  const P = mesh.positions, I = mesh.indices;
  if (I.length / 3 <= target) return mesh;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  let cell = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 400, best = mesh;
  for (let step = 0; step < 40; step++) {
    const map = new Map(), pos = [], idx = [], sum = [];
    const rep = (v) => {
      const k = Math.floor((P[3 * v] - x0) / cell) + ',' + Math.floor((P[3 * v + 1] - y0) / cell) + ',' + Math.floor((P[3 * v + 2] - z0) / cell);
      let r = map.get(k);
      if (r === undefined) { r = pos.length / 3; map.set(k, r); pos.push(0, 0, 0); sum.push(0); }
      pos[3 * r] += P[3 * v]; pos[3 * r + 1] += P[3 * v + 1]; pos[3 * r + 2] += P[3 * v + 2]; sum[r]++;
      return r;
    };
    const rid = new Map();
    for (let k = 0; k < I.length; k += 3) {
      const a = rep(I[k]), b = rep(I[k + 1]), c = rep(I[k + 2]);
      if (a !== b && b !== c && a !== c) idx.push(a, b, c);
    }
    void rid;
    for (let r = 0; r < sum.length; r++) { pos[3 * r] /= sum[r]; pos[3 * r + 1] /= sum[r]; pos[3 * r + 2] /= sum[r]; }
    best = { positions: pos, indices: idx };
    if (idx.length / 3 <= target) break;
    cell *= 1.25;
  }
  return best;
}

/**
 * The whole element list as meshes, kept under a triangle budget (ModelCraft takes 60,000 in one call): the steps round a turn go 96, 48, 24; then the form
 * membrane and the bars are left out (named in `skipped`); then the big meshes (oval, long, joined plans) are thinned by vertex clustering (`thinned` = true).
 */
export function tessElements(elements, { maxTriangles = 55000, segments = 96, skip = [] } = {}) {
  const order = [(e) => e.material === 'membrane' || e.key === 'membrane', (e) => e.ifc === 'IFCREINFORCINGBAR'];
  let list = elements.filter((e) => !skip.includes(e.key)), skipped = [], seg = segments, thinned = false;
  const make = () => list.map((e) => ({ key: e.key, name: e.name, group: e.group, color: e.color, alpha: e.alpha ?? 1, mesh: tessElement(e, { segments: seg }) }));
  const count = (items) => items.reduce((s, x) => s + x.mesh.indices.length / 3, 0);
  let items = make();
  while (count(items) > maxTriangles && seg > 24) { seg /= 2; items = make(); }
  for (const drop of order) {
    if (count(items) <= maxTriangles) break;
    if (!list.some(drop)) continue;
    skipped = skipped.concat(list.filter(drop).map((e) => e.key)); list = list.filter((e) => !drop(e)); items = make();
  }
  const total = count(items);
  if (total > maxTriangles) {
    const k = maxTriangles / total;
    items = items.map((x) => ({ ...x, mesh: decimate(x.mesh, Math.max(200, Math.floor((x.mesh.indices.length / 3) * k))) })); thinned = true;
  }
  return { items, triangles: count(items), segments: seg, skipped, thinned };
}
