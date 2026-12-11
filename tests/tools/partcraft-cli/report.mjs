/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.mjs — what `partcraft check --report` needs besides the part: a soundness test of the triangle mesh, its measures,
 * a small software renderer (z-buffer, flat shading, silhouette and sharp edges) and a PNG writer on Node's own zlib.
 * No dependency, no GPU, no fonts, no text in the pictures: the same bytes on every machine.
 *
 * Mesh = { positions: flat xyz, indices: flat triples }. Units are the part's (mm).
 */
import zlib from 'node:zlib';

export const SELF_CUT_LIMIT = 20000;   // triangles; above this the self-cut test is not run and the report says so

// ---------------------------------------------------------------- welding
function weld(mesh) {
  const P = mesh.positions, I = mesh.indices;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const q = diag * 1e-6;
  const ids = new Map(), xyz = [], map = new Int32Array(P.length / 3);
  for (let i = 0; i < map.length; i++) {
    const key = Math.round(P[3 * i] / q) + ',' + Math.round(P[3 * i + 1] / q) + ',' + Math.round(P[3 * i + 2] / q);
    let id = ids.get(key);
    if (id === undefined) { id = xyz.length / 3; ids.set(key, id); xyz.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); }
    map[i] = id;
  }
  const tris = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = map[I[t]], b = map[I[t + 1]], c = map[I[t + 2]];
    if (a === b || b === c || a === c) continue;   // collapsed triangle: no area
    tris.push(a, b, c);
  }
  return { xyz: Float64Array.from(xyz), tris: Int32Array.from(tris), diag, lo, hi };
}

// ---------------------------------------------------------------- measures
export function measures(mesh) {
  const { xyz, tris } = weld(mesh);
  let vol = 0, area = 0, cx = 0, cy = 0, cz = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = 3 * tris[t], b = 3 * tris[t + 1], c = 3 * tris[t + 2];
    const ax = xyz[a], ay = xyz[a + 1], az = xyz[a + 2], bx = xyz[b], by = xyz[b + 1], bz = xyz[b + 2], qx = xyz[c], qy = xyz[c + 1], qz = xyz[c + 2];
    const v = (ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx)) / 6;
    vol += v; cx += v * (ax + bx + qx) / 4; cy += v * (ay + by + qy) / 4; cz += v * (az + bz + qz) / 4;
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = qx - ax, wy = qy - ay, wz = qz - az;
    area += 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  return { signedVolume: vol, area, centerOfMass: Math.abs(vol) > 1e-12 ? [cx / vol, cy / vol, cz / vol] : null };
}

// ---------------------------------------------------------------- soundness
/**
 * Tests the triangles. Closed = every welded edge is used by exactly two triangles, once in each direction (so also consistently
 * wound). Outward = the signed volume is positive. Self-cuts = a triangle edge passes through another triangle that does not
 * share a corner with it (triangles that touch at a corner or along an edge are not tested against each other; coplanar overlaps
 * are not found); skipped above SELF_CUT_LIMIT triangles.
 */
export function soundness(mesh) {
  const w = weld(mesh), { xyz, tris } = w, nt = tris.length / 3;
  const dir = new Map();
  for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) {
    const key = tris[t + k] * 4294967296 + tris[t + (k + 1) % 3];
    dir.set(key, (dir.get(key) || 0) + 1);
  }
  let open = 0, nonManifold = 0, misWound = 0;
  const seen = new Set();
  for (const [key, n] of dir) {
    const a = Math.floor(key / 4294967296), b = key % 4294967296;
    const und = Math.min(a, b) * 4294967296 + Math.max(a, b);
    if (seen.has(und)) continue; seen.add(und);
    const f = n, r = dir.get(b * 4294967296 + a) || 0;
    if (f === 1 && r === 1) continue;
    if (f + r === 1) open++;
    else if (f + r === 2) misWound++;
    else nonManifold++;
  }
  const m = measures(mesh);
  const out = {
    triangles: nt, edges: seen.size, openEdges: open, nonManifoldEdges: nonManifold, inconsistentEdges: misWound,
    closed: nt > 0 && open === 0 && nonManifold === 0 && misWound === 0,
    outwardNormals: nt > 0 && m.signedVolume > 0,
    selfCuts: null, selfCutTest: null,
  };
  out.selfCutTest = `A triangle edge crossing the inside of a triangle that shares no corner with it, tested on the triangles (welded to ${(w.diag * 1e-6).toExponential(1)} mm); coplanar overlaps and touching faces are not tested; not run above ${SELF_CUT_LIMIT} triangles.`;
  if (nt <= SELF_CUT_LIMIT && nt > 0) out.selfCuts = selfCuts(xyz, tris, w.diag);
  return out;
}

function selfCuts(xyz, tris, diag) {
  const nt = tris.length / 3, eps = diag * 1e-9;
  const lo = new Float64Array(nt * 3), hi = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const a = xyz[3 * tris[3 * t] + k], b = xyz[3 * tris[3 * t + 1] + k], c = xyz[3 * tris[3 * t + 2] + k];
    lo[3 * t + k] = Math.min(a, b, c); hi[3 * t + k] = Math.max(a, b, c);
  }
  const order = Array.from({ length: nt }, (_, i) => i).sort((p, q) => lo[3 * p] - lo[3 * q]);
  let count = 0;
  const share = (p, q) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (tris[3 * p + i] === tris[3 * q + j]) return true; return false; };
  for (let ii = 0; ii < nt; ii++) {
    const p = order[ii];
    for (let jj = ii + 1; jj < nt; jj++) {
      const q = order[jj];
      if (lo[3 * q] > hi[3 * p]) break;
      if (lo[3 * q + 1] > hi[3 * p + 1] || lo[3 * p + 1] > hi[3 * q + 1] || lo[3 * q + 2] > hi[3 * p + 2] || lo[3 * p + 2] > hi[3 * q + 2]) continue;
      if (share(p, q)) continue;
      if (pierces(xyz, tris, p, q, eps) || pierces(xyz, tris, q, p, eps)) count++;
    }
  }
  return count;
}

/** does an edge of triangle p pass through the inside of triangle q (Möller–Trumbore on each edge segment)? */
function pierces(xyz, tris, p, q, eps) {
  const g = (i) => [xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2]];
  const A = g(tris[3 * q]), B = g(tris[3 * q + 1]), C = g(tris[3 * q + 2]);
  const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  for (let k = 0; k < 3; k++) {
    const s = g(tris[3 * p + k]), e = g(tris[3 * p + (k + 1) % 3]);
    const d = [e[0] - s[0], e[1] - s[1], e[2] - s[2]];
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const a = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(a) < 1e-14 * (Math.hypot(...d) * Math.hypot(...e1) * Math.hypot(...e2) || 1)) continue;   // parallel
    const f = 1 / a, sv = [s[0] - A[0], s[1] - A[1], s[2] - A[2]];
    const u = f * (sv[0] * h[0] + sv[1] * h[1] + sv[2] * h[2]);
    if (u <= 1e-9 || u >= 1 - 1e-9) continue;
    const qv = [sv[1] * e1[2] - sv[2] * e1[1], sv[2] * e1[0] - sv[0] * e1[2], sv[0] * e1[1] - sv[1] * e1[0]];
    const v = f * (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]);
    if (v <= 1e-9 || u + v >= 1 - 1e-9) continue;
    const t = f * (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]);
    if (t > 1e-9 && t < 1 - 1e-9) return true;
  }
  return false;
}

// ---------------------------------------------------------------- pictures
const norm = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** screen right, screen up, toward the viewer (Y is up, as in PartCraft) */
export const VIEWS = (() => {
  const w = norm([1, 0.8, 1]), r = norm(cross([0, 1, 0], w));
  return {
    front: { r: [1, 0, 0], u: [0, 1, 0], w: [0, 0, 1] },
    top: { r: [1, 0, 0], u: [0, 0, -1], w: [0, 1, 0] },
    right: { r: [0, 0, -1], u: [0, 1, 0], w: [1, 0, 0] },
    iso: { r, u: cross(w, r), w },
  };
})();

/** → { width, height, rgb: Uint8Array, covered: share of pixels the part covers } */
export function render(mesh, viewName, size = 800) {
  const V = VIEWS[viewName];
  const { xyz, tris } = weld(mesh), nt = tris.length / 3;
  const N = size, rgb = new Uint8Array(N * N * 3).fill(255);
  if (!nt) return { width: N, height: N, rgb, covered: 0 };
  const nv = xyz.length / 3, sx = new Float64Array(nv), sy = new Float64Array(nv), sz = new Float64Array(nv);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < nv; i++) {
    const p = [xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2]];
    sx[i] = dot(p, V.r); sy[i] = dot(p, V.u); sz[i] = dot(p, V.w);
    x0 = Math.min(x0, sx[i]); x1 = Math.max(x1, sx[i]); y0 = Math.min(y0, sy[i]); y1 = Math.max(y1, sy[i]);
  }
  const span = Math.max(x1 - x0, y1 - y0, 1e-9), pad = 0.07, scale = N * (1 - 2 * pad) / span;
  const ox = N / 2 - scale * (x0 + x1) / 2, oy = N / 2 + scale * (y0 + y1) / 2;
  const px = (i) => ox + scale * sx[i], py = (i) => oy - scale * sy[i];
  // smooth groups: triangles that meet at less than 25° belong together; a group boundary is a drawn edge
  const group = smoothGroups(xyz, tris, nt);
  const depth = new Float64Array(N * N).fill(-Infinity), gid = new Int32Array(N * N).fill(-1);
  const light = norm([-0.35, 0.5, 1]);   // from the upper left, toward the viewer
  for (let t = 0; t < nt; t++) {
    const ia = tris[3 * t], ib = tris[3 * t + 1], ic = tris[3 * t + 2];
    const n = norm(cross([xyz[3 * ib] - xyz[3 * ia], xyz[3 * ib + 1] - xyz[3 * ia + 1], xyz[3 * ib + 2] - xyz[3 * ia + 2]], [xyz[3 * ic] - xyz[3 * ia], xyz[3 * ic + 1] - xyz[3 * ia + 1], xyz[3 * ic + 2] - xyz[3 * ia + 2]]));
    const ns = [dot(n, V.r), dot(n, V.u), dot(n, V.w)];
    const shade = 0.3 + 0.7 * Math.abs(ns[0] * light[0] + ns[1] * light[1] + ns[2] * light[2]);
    const col = Math.round(60 + 170 * shade), colB = Math.min(255, Math.round(col * 1.06));
    const ax = px(ia), ay = py(ia), bx = px(ib), by = py(ib), cx = px(ic), cy = py(ic);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-12) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(N - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const X = x + 0.5, Y = y + 0.5;
      const l0 = ((bx - X) * (cy - Y) - (cx - X) * (by - Y)) / area, l1 = ((cx - X) * (ay - Y) - (ax - X) * (cy - Y)) / area, l2 = 1 - l0 - l1;
      if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
      const z = l0 * sz[ia] + l1 * sz[ib] + l2 * sz[ic], o = y * N + x;
      if (z <= depth[o]) continue;
      depth[o] = z; gid[o] = group[t];
      rgb[3 * o] = col; rgb[3 * o + 1] = col; rgb[3 * o + 2] = colB;
    }
  }
  // edges: silhouette (part next to background), a change of smooth group, or a jump in depth
  let zmin = Infinity, zmax = -Infinity;
  for (let o = 0; o < N * N; o++) if (depth[o] > -Infinity) { if (depth[o] < zmin) zmin = depth[o]; if (depth[o] > zmax) zmax = depth[o]; }
  const zr = Math.max(zmax - zmin, 0), jump = Math.max(0.04 * zr, 0.01 * Math.hypot(...[0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < nv; i++) { lo = Math.min(lo, xyz[3 * i + k]); hi = Math.max(hi, xyz[3 * i + k]); } return hi - lo; })));
  let covered = 0;
  const edge = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x;
    if (gid[o] >= 0) covered++;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const x2 = x + dx, y2 = y + dy;
      if (x2 >= N || y2 >= N) { if (gid[o] >= 0) edge[o] = 1; continue; }
      const o2 = y2 * N + x2;
      if ((gid[o] < 0) !== (gid[o2] < 0)) edge[gid[o] >= 0 ? o : o2] = 1;
      else if (gid[o] >= 0 && (gid[o] !== gid[o2] || Math.abs(depth[o] - depth[o2]) > jump)) edge[depth[o] < depth[o2] ? o : o2] = 1;
    }
  }
  for (let o = 0; o < N * N; o++) if (edge[o]) { rgb[3 * o] = 24; rgb[3 * o + 1] = 28; rgb[3 * o + 2] = 34; }
  return { width: N, height: N, rgb, covered: covered / (N * N) };
}

function smoothGroups(xyz, tris, nt) {
  const parent = Int32Array.from({ length: nt }, (_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const nrm = new Float64Array(nt * 3), sliver = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = 3 * tris[3 * t], b = 3 * tris[3 * t + 1], c = 3 * tris[3 * t + 2];
    const n = norm(cross([xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]], [xyz[c] - xyz[a], xyz[c + 1] - xyz[a + 1], xyz[c + 2] - xyz[a + 2]]));
    nrm[3 * t] = n[0]; nrm[3 * t + 1] = n[1]; nrm[3 * t + 2] = n[2];
    const e = [Math.hypot(xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]), Math.hypot(xyz[c] - xyz[b], xyz[c + 1] - xyz[b + 1], xyz[c + 2] - xyz[b + 2]), Math.hypot(xyz[a] - xyz[c], xyz[a + 1] - xyz[c + 1], xyz[a + 2] - xyz[c + 2])];
    const m = Math.max(...e), cr = cross([xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]], [xyz[c] - xyz[a], xyz[c + 1] - xyz[a + 1], xyz[c + 2] - xyz[a + 2]]);
    sliver[t] = Math.hypot(...cr) / (m * m || 1) < 0.03 ? 1 : 0;   // a sliver's normal is too noisy to tell a crease
  }
  const owner = new Map(), cos = Math.cos(25 * Math.PI / 180);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const a = tris[3 * t + k], b = tris[3 * t + (k + 1) % 3];
    const key = Math.min(a, b) * 4294967296 + Math.max(a, b);
    const o = owner.get(key);
    if (o === undefined) owner.set(key, t);
    else if (sliver[o] || sliver[t] || nrm[3 * o] * nrm[3 * t] + nrm[3 * o + 1] * nrm[3 * t + 1] + nrm[3 * o + 2] * nrm[3 * t + 2] >= cos) parent[find(o)] = find(t);
  }
  const g = new Int32Array(nt);
  for (let t = 0; t < nt; t++) g[t] = find(t);
  return g;
}

// ---------------------------------------------------------------- PNG
const crcTable = (() => { const T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; } return T; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function encodePng({ width, height, rgb }) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); Buffer.from(data).copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width * 3 + 1)] = 0; Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** decode a PNG written by encodePng (8-bit RGB, filter 0) — for tests */
export function decodePng(buf) {
  let p = 8, w = 0, h = 0; const idat = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8); if (type === 'IHDR') { w = buf.readUInt32BE(p + 8); h = buf.readUInt32BE(p + 12); } if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) raw.copy(rgb, y * w * 3, y * (w * 3 + 1) + 1, (y + 1) * (w * 3 + 1));
  return { width: w, height: h, rgb };
}
