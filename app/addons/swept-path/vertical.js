/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vertical.js — the vertical carry of a run (0.12 SW.4): the elevation of the road under the vehicle along the path, taken from where the path
 * came from. The solver itself stays plan-only (it moves the vehicle on a plane); this module adds the heights the run is stamped and reported at.
 *
 *   elevationOf(src) → (s) → z | null     s = distance along the path from its start
 *       { kind: 'alignment', al, profile, ground }  the design profile where it has one, else the existing ground on the centre line (drive.js elevationAlong)
 *       { kind: 'line', pts }                       the line's own z, linear by distance along it, level past its ends (vertices without a z are skipped)
 *   carry(frames, elev) → { zs: [z per frame], start, end, maxGrade (rise over run, never negative) } | null when no elevation is known
 *   zAtPoint(path, elev) → (p) → z   the elevation of the point of `path` nearest to p (a stamped wheel path, envelope or body corner)
 */
import { elevationAlong } from '../../drive.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function elevationOf(src) {
  if (!src) return () => null;
  if (src.kind === 'alignment' && src.al) {
    const at = elevationAlong(src.al, src.profile || null, src.ground || null), s0 = src.al.start || 0;
    return (s) => { const z = at(s0 + s); return fin(z) ? z : null; };
  }
  if (src.kind === 'line' && Array.isArray(src.pts)) {
    const pts = src.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const have = pts.map((p, i) => (fin(p.z) ? { d: cum[i], z: p.z } : null)).filter(Boolean);
    if (!have.length) return () => null;
    return (s) => {
      if (s <= have[0].d) return have[0].z;
      for (let i = 1; i < have.length; i++) if (s <= have[i].d) { const a = have[i - 1], b = have[i], L = b.d - a.d; return L > 1e-12 ? a.z + ((s - a.d) / L) * (b.z - a.z) : b.z; }
      return have[have.length - 1].z;
    };
  }
  return () => null;
}

export function carry(frames, elev) {
  if (!Array.isArray(frames) || !frames.length || typeof elev !== 'function') return null;
  const zs = frames.map((f) => elev(f.s));
  if (zs.some((z) => !fin(z))) {
    const first = zs.find(fin); if (first === undefined) return null;   // before the first known height, level at it
    let last = first; for (let i = 0; i < zs.length; i++) { if (fin(zs[i])) last = zs[i]; else zs[i] = last; }
  }
  let maxGrade = 0;
  for (let i = 1; i < frames.length; i++) { const ds = frames[i].s - frames[i - 1].s; if (ds > 1e-9) maxGrade = Math.max(maxGrade, Math.abs(zs[i] - zs[i - 1]) / ds); }
  return { zs, start: zs[0], end: zs[zs.length - 1], maxGrade };
}

export function zAtPoint(path, elev) {
  const P = path || [], cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
  return (p) => {
    if (P.length < 2) return elev(0);
    let best = Infinity, bs = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
      const u = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
      const d = Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
      if (d < best) { best = d; bs = cum[i - 1] + u * Math.sqrt(L2); }
    }
    return elev(bs);
  };
}
