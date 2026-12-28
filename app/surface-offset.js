/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface-offset.js — Offset surface: a copy of a TIN surface moved straight up or down by a typed height, kept as an extra surface.
 * No DOM, no strings (tools/civilcraft-test/test-civilcraft-surface-offset.mjs drives it); the panel is surface-offset-ui.js.
 * The offset is VERTICAL: only z moves, so the plan shape never changes and nothing folds at a ridge.
 *
 *   offsetTin({ pts, faces }, dz)        → a new { pts, faces } (the input is not touched)
 *   clipTin({ pts, faces }, outline, maxPts) → { pts, faces } cut at the outline [{x,y}…] (triangles are split at its sides; z stays on each triangle's plane)
 *                                          | { why: 'outline' (it crosses itself) | 'empty' | 'points' (more than maxPts) }
 *   nameFor(source, dz, taken, words)    → "<source> -0.30" ("<source> copy" at height 0), " (2)", " (3)" … when the name is taken
 *   heightText(dz)                       → "-0.30", "+1.25", "-0.125"
 *   checkLimits(list, nPts, nTris)       → null | 'max' | 'points' | 'total'   (list = the project's extra surfaces, [{ nPts }])
 */
import { clipTri, polyArea, triangulateOutline } from './surface-volume.js';
import { MAX_EXTRA, MAX_EXTRA_POINTS, MAX_TOTAL_POINTS } from './extra-surfaces.js';

const MAX_TRIS = 1e7;   // the project file's limit for a surface's triangles

export function offsetTin({ pts, faces }, dz) {
  return { pts: pts.map((p) => ({ x: p.x, y: p.y, z: p.z + dz })), faces: faces.map((f) => [f[0], f[1], f[2]]) };
}

export function heightText(dz) {
  const two = Math.abs(dz * 100 - Math.round(dz * 100)) < 1e-6;
  const s = Math.abs(dz).toFixed(two ? 2 : 3);
  return Number(s) === 0 ? s : (dz < 0 ? '-' : '+') + s;
}

export function nameFor(source, dz, taken = [], words = { copy: 'copy' }) {
  const tail = ' ' + (dz === 0 ? words.copy : heightText(dz));
  const used = new Set(taken.map((n) => String(n).trim().toLowerCase()));
  const stem = String(source).trim();
  return uniqueName(stem.slice(0, 120 - tail.length) + tail, used);
}

/** `name` as it is, or with " (2)", " (3)" … when a surface already has it (kept within the 120 characters a name may have). */
export function uniqueName(name, taken) {
  const used = taken instanceof Set ? taken : new Set([...taken].map((n) => String(n).trim().toLowerCase()));
  const base = String(name).trim().slice(0, 120);
  let out = base;
  for (let k = 2; used.has(out.toLowerCase()); k++) { const n = ' (' + k + ')'; out = base.slice(0, 120 - n.length) + n; }
  return out;
}

export function checkLimits(list, nPts, nTris = 0) {
  if (list.length >= MAX_EXTRA) return 'max';
  if (nPts > MAX_EXTRA_POINTS || nTris > MAX_TRIS) return 'points';
  if (list.reduce((n, m) => n + (m.nPts || 0), 0) + nPts > MAX_TOTAL_POINTS) return 'total';
  return null;
}

export function clipTin({ pts, faces }, outline, maxPts = MAX_EXTRA_POINTS) {
  if (!outline || outline.length < 3) return { why: 'outline' };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of outline) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, scale = Math.max(x1 - x0, y1 - y0, 1);   // work near zero: map coordinates are large
  const ears = triangulateOutline(outline.map((p) => ({ x: p.x - cx, y: p.y - cy })), scale);
  if (!ears) return { why: 'outline' };
  for (const e of ears) e.box = [Math.min(e[0], e[2], e[4]), Math.min(e[1], e[3], e[5]), Math.max(e[0], e[2], e[4]), Math.max(e[1], e[3], e[5])];
  // corners that fall on the same place are one point (two neighbor triangles cut by the same side give the same point twice)
  const eps = scale * 1e-9, outP = [], outF = [], cells = new Map();
  function add(x, y, z) {
    const i = Math.floor(x / (eps * 4)), j = Math.floor(y / (eps * 4));
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      for (const k of cells.get(a + ',' + b) || []) if (Math.abs(outP[k].x - cx - x) <= eps && Math.abs(outP[k].y - cy - y) <= eps) return k;
    }
    const key = i + ',' + j, k = outP.length;
    outP.push({ x: x + cx, y: y + cy, z });
    (cells.get(key) || cells.set(key, []).get(key)).push(k);
    return k;
  }
  const tiny = eps * eps;
  const area2 = (a, b, c) => (outP[b].x - outP[a].x) * (outP[c].y - outP[a].y) - (outP[b].y - outP[a].y) * (outP[c].x - outP[a].x);
  const tri = (a, b, c) => { if (a !== b && b !== c && a !== c && area2(a, b, c) > tiny) outF.push([a, b, c]); };

  for (const f of faces) {
    const A = pts[f[0]], B = pts[f[1]], C = pts[f[2]];
    if (Math.max(A.x, B.x, C.x) < x0 || Math.min(A.x, B.x, C.x) > x1 || Math.max(A.y, B.y, C.y) < y0 || Math.min(A.y, B.y, C.y) > y1) continue;
    const ax = A.x - cx, ay = A.y - cy, bx = B.x - cx, by = B.y - cy, qx = C.x - cx, qy = C.y - cy;
    const det = (bx - ax) * (qy - ay) - (qx - ax) * (by - ay);
    if (!(Math.abs(det) > tiny)) continue;
    const gx = ((B.z - A.z) * (qy - ay) - (C.z - A.z) * (by - ay)) / det, gy = ((C.z - A.z) * (bx - ax) - (B.z - A.z) * (qx - ax)) / det;
    const source = det > 0 ? [ax, ay, bx, by, qx, qy] : [ax, ay, qx, qy, bx, by];
    const lx = Math.min(ax, bx, qx), ly = Math.min(ay, by, qy), hx = Math.max(ax, bx, qx), hy = Math.max(ay, by, qy);
    for (const e of ears) {
      if (e.box[0] > hx || e.box[2] < lx || e.box[1] > hy || e.box[3] < ly) continue;
      const poly = clipTri(source, e);
      if (!poly || !(polyArea(poly) > tiny)) continue;
      const ids = [];
      for (let k = 0; k < poly.length; k += 2) {
        const x = poly[k], y = poly[k + 1];
        const own = [A, B, C].find((p) => Math.abs(p.x - cx - x) <= eps && Math.abs(p.y - cy - y) <= eps);   // a corner of the source triangle keeps its own numbers
        const id = own ? add(own.x - cx, own.y - cy, own.z) : add(x, y, A.z + gx * (x - ax) + gy * (y - ay));
        if (ids[ids.length - 1] !== id && ids[0] !== id) ids.push(id);
      }
      const n = ids.length;
      if (n < 3) continue;
      // a fan from a corner where no fan triangle is flat; a piece with points in line on several sides is fanned from its middle instead
      let from = -1;
      for (let s = 0; s < n && from < 0; s++) {
        let good = true;
        for (let k = 1; k < n - 1 && good; k++) good = area2(ids[s], ids[(s + k) % n], ids[(s + k + 1) % n]) > tiny;
        if (good) from = s;
      }
      if (from >= 0) for (let k = 1; k < n - 1; k++) tri(ids[from], ids[(from + k) % n], ids[(from + k + 1) % n]);
      else {
        let mx = 0, my = 0;
        for (const id of ids) { mx += outP[id].x - cx; my += outP[id].y - cy; }
        mx /= n; my /= n;
        const mid = add(mx, my, A.z + gx * (mx - ax) + gy * (my - ay));
        for (let k = 0; k < n; k++) tri(mid, ids[k], ids[(k + 1) % n]);
      }
    }
    if (outP.length > maxPts || outF.length > MAX_TRIS) return { why: 'points' };
  }
  if (!outF.length) return { why: 'empty' };
  // points that ended up in no triangle are left out
  const at = new Int32Array(outP.length).fill(-1), used = [];
  for (const f of outF) for (let k = 0; k < 3; k++) { let i = at[f[k]]; if (i < 0) { i = at[f[k]] = used.length; used.push(outP[f[k]]); } f[k] = i; }
  return { pts: used, faces: outF };
}
