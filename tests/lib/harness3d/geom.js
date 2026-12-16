/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geom.js — boxes, meshes and the reading of an assembly for the Harness in 3-D add-on (0.12 EC.3.2). DOM-free, mm, 64-bit numbers.
 *
 * box = { x0, y0, z0, x1, y1, z1 }.  An assembly is read as a list of bodies: { name, tris: [[[x,y,z],[x,y,z],[x,y,z]]], box } (OBJ groups / objects, or one STL solid).
 * The router treats a body as boxes: its bounding box, or (finer) the grid cells of a chosen size that any of its triangles touch.
 *
 *   inflate(box, r) · contains(box, p, eps) · segmentHitsBox(a, b, box, eps) → bool (the open interior is crossed by more than eps)
 *   readObj(text) · readStl(textOrBytes) → { bodies } · boxOfTris(tris) · meshBoxes(tris, cell) → [box]  (triangle–box overlap by the separating-axis test)
 *   dist(a, b) · pathLength(points)
 */
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const pathLength = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };
export const inflate = (b, r) => ({ x0: b.x0 - r, y0: b.y0 - r, z0: b.z0 - r, x1: b.x1 + r, y1: b.y1 + r, z1: b.z1 + r });
export const contains = (b, p, eps = 0) => p[0] > b.x0 + eps && p[0] < b.x1 - eps && p[1] > b.y0 + eps && p[1] < b.y1 - eps && p[2] > b.z0 + eps && p[2] < b.z1 - eps;

/** Slab test, shrunk by eps so that touching a face or sliding along an edge is not a hit. */
export function segmentHitsBox(a, b, box, eps = 1e-7) {
  const lo = [box.x0 + eps, box.y0 + eps, box.z0 + eps], hi = [box.x1 - eps, box.y1 - eps, box.z1 - eps];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-15) { if (a[k] <= lo[k] || a[k] >= hi[k]) return false; continue; }
    let u = (lo[k] - a[k]) / d, v = (hi[k] - a[k]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 >= t1) return false;
  }
  return t1 > t0;
}

export function boxOfTris(tris) {
  const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const t of tris) for (const p of t) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]); b.z0 = Math.min(b.z0, p[2]); b.z1 = Math.max(b.z1, p[2]); }
  return b;
}

export function readObj(text) {
  const V = [], bodies = [];
  let cur = null;
  const start = (name) => { cur = { name: name || 'body' + (bodies.length + 1), tris: [] }; bodies.push(cur); };
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('v ')) { const p = line.slice(2).trim().split(/\s+/).map(Number); if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) V.push(p.slice(0, 3)); }
    else if (line.startsWith('o ') || line.startsWith('g ')) { if (!cur || cur.tris.length) start(line.slice(2).trim()); else cur.name = line.slice(2).trim() || cur.name; }
    else if (line.startsWith('f ')) {
      const idx = line.slice(2).trim().split(/\s+/).map((s) => { const n = parseInt(s.split('/')[0], 10); return n < 0 ? V.length + n : n - 1; });
      if (idx.some((i) => !(i >= 0 && i < V.length)) || idx.length < 3) continue;
      if (!cur) start('');
      for (let i = 1; i + 1 < idx.length; i++) cur.tris.push([V[idx[0]], V[idx[i]], V[idx[i + 1]]]);
    }
  }
  const out = bodies.filter((b) => b.tris.length).map((b) => ({ ...b, box: boxOfTris(b.tris) }));
  return { bodies: out };
}

export function readStl(data) {
  const bytes = typeof data === 'string' ? null : data instanceof Uint8Array ? data : new Uint8Array(data);
  const tris = [];
  const binary = bytes && bytes.length >= 84 && (() => { const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true); return 84 + n * 50 === bytes.length; })();
  if (binary) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = dv.getUint32(80, true);
    for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; const t = []; for (let v = 0; v < 3; v++) t.push([dv.getFloat32(o + v * 12, true), dv.getFloat32(o + v * 12 + 4, true), dv.getFloat32(o + v * 12 + 8, true)]); tris.push(t); }
  } else {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(bytes);
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    let m, cur = [];
    while ((m = re.exec(text))) { cur.push([Number(m[1]), Number(m[2]), Number(m[3])]); if (cur.length === 3) { if (cur.every((p) => p.every(Number.isFinite))) tris.push(cur); cur = []; } }
  }
  return { bodies: tris.length ? [{ name: 'solid', tris, box: boxOfTris(tris) }] : [] };
}

// Triangle against axis-aligned box: the separating-axis test (13 axes: the box's three, the triangle's normal, nine edge crosses).
export function triBox(tri, c, h) {
  const v = tri.map((p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  const e = [[v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], [v[2][0] - v[1][0], v[2][1] - v[1][1], v[2][2] - v[1][2]], [v[0][0] - v[2][0], v[0][1] - v[2][1], v[0][2] - v[2][2]]];
  const sep = (ax) => { const p = v.map((q) => q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2]); const r = h[0] * Math.abs(ax[0]) + h[1] * Math.abs(ax[1]) + h[2] * Math.abs(ax[2]); return Math.min(...p) > r + 1e-12 || Math.max(...p) < -r - 1e-12; };
  for (let k = 0; k < 3; k++) { const ax = [0, 0, 0]; ax[k] = 1; if (sep(ax)) return false; }
  const n = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]];
  if (Math.hypot(...n) > 1e-18 && sep(n)) return false;
  for (const ed of e) for (let k = 0; k < 3; k++) { const u = [0, 0, 0]; u[k] = 1; const ax = [ed[1] * u[2] - ed[2] * u[1], ed[2] * u[0] - ed[0] * u[2], ed[0] * u[1] - ed[1] * u[0]]; if (Math.hypot(...ax) > 1e-18 && sep(ax)) return false; }
  return true;
}

/** The grid cells (size `cell`) that a triangle mesh touches, as boxes; neighbouring cells are joined into rows, slabs and blocks. */
export function meshBoxes(tris, cell) {
  const bb = boxOfTris(tris), s = Math.max(cell, 1e-6), occ = new Set(), h = [s / 2, s / 2, s / 2];
  const key = (i, j, k) => i + ',' + j + ',' + k;
  for (const t of tris) {
    const b = boxOfTris([t]);
    const rng = (lo, hi, o, top) => { const nmax = Math.max(0, Math.ceil((top - o) / s - 1e-9) - 1), a = Math.min(nmax, Math.floor((lo - o) / s + 1e-9)), c = Math.min(nmax, Math.ceil((hi - o) / s - 1e-9) - 1); return [a, Math.max(a, c)]; };   // a face exactly on a cell boundary belongs to one cell only
    const [i0, i1] = rng(b.x0, b.x1, bb.x0, bb.x1), [j0, j1] = rng(b.y0, b.y1, bb.y0, bb.y1), [k0, k1] = rng(b.z0, b.z1, bb.z0, bb.z1);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      if (occ.has(key(i, j, k))) continue;
      if (triBox(t, [bb.x0 + (i + 0.5) * s, bb.y0 + (j + 0.5) * s, bb.z0 + (k + 0.5) * s], h)) occ.add(key(i, j, k));
    }
  }
  const cells = [...occ].map((k) => k.split(',').map(Number)).sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  let out = [];
  for (let n = 0; n < cells.length;) {
    let m = n;
    while (m + 1 < cells.length && cells[m + 1][1] === cells[n][1] && cells[m + 1][2] === cells[n][2] && cells[m + 1][0] === cells[m][0] + 1) m++;
    out.push({ x0: bb.x0 + cells[n][0] * s, x1: bb.x0 + (cells[m][0] + 1) * s, y0: bb.y0 + cells[n][1] * s, y1: bb.y0 + (cells[n][1] + 1) * s, z0: bb.z0 + cells[n][2] * s, z1: bb.z0 + (cells[n][2] + 1) * s });
    n = m + 1;
  }
  // then rows into slabs (same x range, same z range, next to each other in y), and slabs into blocks (same x and y ranges, next in z): fewer boxes, no seams inside a flat part
  const merge = (list, same, lo, hi) => {
    list.sort((p, q) => same.reduce((d, k) => d || p[k] - q[k], 0) || p[lo] - q[lo]);
    const res = [];
    for (const b of list) { const l = res[res.length - 1]; if (l && same.every((k) => Math.abs(l[k] - b[k]) < 1e-9) && Math.abs(l[hi] - b[lo]) < 1e-9) l[hi] = b[hi]; else res.push({ ...b }); }
    return res;
  };
  out = merge(out, ['x0', 'x1', 'z0', 'z1'], 'y0', 'y1');
  out = merge(out, ['x0', 'x1', 'y0', 'y1'], 'z0', 'z1');
  return out;
}
