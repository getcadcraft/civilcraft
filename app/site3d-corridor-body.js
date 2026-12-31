/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site3d-corridor-body.js: 0.14 FX.1020 (suggestion 2613), s-3212 follow-up. Every design part of a corridor as closed meshes in the 3D view (Show >
 * Corridor components, on by default; the separate "Road surfaces" top sheet is gone): pavement courses at their thickness, template components,
 * side slopes (tinted cut or fill), and any other stretch of the section (a plain lane or shoulder, a custom point code such as EP, an opening for
 * another road, the pavement inside a curb return) as a slab SLAB_M thick. No stretch depends on its point code to be drawn: the code only picks its
 * color. Each stretch is closed from one section to the next. At the corridor's first and last section a face closes the space down (or up) to the
 * existing ground, so no hole shows where the clipped ground was cut away. No DOM, no three.js.
 *
 *   corridorBodyMesh(B, corridors, L, C, { k, compColor, groundAt, roads })   → triangle count
 *     B = the scene's meshBuilder (or clipBuilder, which also caps the closed shapes it cuts); corridors = site3d's input.corridors (sections with det
 *     points: x, y, z, code, layers); L(x, y, z) = project to local; C = colors; k = meters per project unit; groundAt(x, y) → existing ground z | null;
 *     roads = all of the scene's corridors (a side road's corner is cut at the one it lies on).
 */

import { triangulate } from './massing.js';
import { inRing, clipBuilder } from './site3d-clip.js';
import { bodyOf } from './junction.js';
import { t } from './i18n.js';

export const COURSE_COLORS = { surface: '#34373b', binder: '#4a4d52', base: '#8f8b82', subbase: '#a79f8c', capping: '#b59f78', other: '#9a9a9a', concrete: '#c4c0b6', wall: '#9c9488', topsoil: '#6b5236', gravel: '#a9abae', cut: '#a07f58', fill: '#8aa05a' };
export const MAX_BODY_TRIANGLES = 1200000;
export const SLAB_M = 0.15;   // the depth of a stretch that has no courses of its own (side slopes too), in meters

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const rgbOf = (hex) => { const v = parseInt(String(hex).replace('#', ''), 16) || 0; return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };

/** Is this course, component or layer gravel (by its name or material)? Gravel is drawn gray, apart from topsoil's brown. */
export function isGravel(p) {
  const words = [t('tpl.mat.gravel'), t('tpl.mat.aggregate')].map((w) => String(w).toLowerCase());
  return [p?.material, p?.name].some((v) => { const s = String(v || '').toLowerCase(); return /gravel|aggregate|crushed/.test(s) || words.includes(s); });
}

/** The color of a top stretch by its point code; any code not known here is pavement. */
function partColor(code, C) {
  if (/^SH/.test(code || '')) return C.shoulder;
  if (/^(FL|TOC|BOC|BC)/.test(code || '')) return C.concrete;
  if (/^STRIP/.test(code || '')) return C.strip;
  if (/^WALK/.test(code || '')) return C.walk;
  return C.asphalt;
}

function side(sec, s) {
  if (sec.det?.[s]) return sec.det[s].map((q, i) => ({ x: q.x, y: q.y, z: q.z, code: i ? q.code : 'CL', layers: q.layers, ...(q.open ? { open: true } : {}) }));
  const a = sec[s];
  return a ? [{ ...a[0], code: 'CL' }, { ...a[1], code: 'EOP' }, { ...a[2], code: 'SH' }, { ...a[3], code: 'DL' }] : [];
}

/** The section's own axis on one side: offset o runs from the centreline out. */
function frame(sec, s) {
  const det = sec.det?.[s];
  if (!det || det.length < 2) return null;
  const dx = det[1].x - det[0].x, dy = det[1].y - det[0].y, len = Math.hypot(dx, dy);
  return len > 1e-9 ? { x: det[0].x, y: det[0].y, ux: dx / len, uy: dy / len } : null;
}
const offsetOf = (f, q) => (q.x - f.x) * f.ux + (q.y - f.y) * f.uy;

/** One flat triangle; `up` turns it to face upward, else the winding is kept as given (walls, undersides). */
function tri(B, a, b, c, col, up) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (!(l > 1e-12)) return 0;
  if (up === true && nz < 0) { nx = -nx; ny = -ny; nz = -nz; [b, c] = [c, b]; }
  if (up === false && nz > 0) { nx = -nx; ny = -ny; nz = -nz; [b, c] = [c, b]; }
  const n = [nx / l, ny / l, nz / l];
  B.tri(B.vert(a, n, col), B.vert(b, n, col), B.vert(c, n, col));
  return 1;
}
const quad = (B, a, b, c, d, col, up) => tri(B, a, b, c, col, up) + tri(B, a, c, d, col, up);

/** One closed solid (all six faces) between the stretch a0-a1 of one section and b0-b1 of the next, from depth d0 to d1 below its top. */
function slab(B, L, a0, a1, b0, b1, d0, d1, col) {
  const P = (q, d) => L(q.x, q.y, q.z - d);
  B.body?.();
  const n = quad(B, P(a0, d0), P(a1, d0), P(b1, d0), P(b0, d0), col, true) + quad(B, P(a0, d1), P(b0, d1), P(b1, d1), P(a1, d1), col, false)
    + quad(B, P(a1, d0), P(a1, d1), P(b1, d1), P(b1, d0), col, null) + quad(B, P(a0, d0), P(b0, d0), P(b0, d1), P(a0, d1), col, null)
    + quad(B, P(a0, d0), P(a0, d1), P(a1, d1), P(a1, d0), col, null) + quad(B, P(b0, d0), P(b1, d0), P(b1, d1), P(b0, d1), col, null);
  B.close?.();
  return n;
}

/** The lowest elevation the named components reach at offset o (their underside there), or null when none lies under it. */
function underside(polys, o) {
  let low = null;
  for (const poly of polys) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if ((p.o - o) * (q.o - o) > 0) continue;
    const z = Math.abs(q.o - p.o) < 1e-9 ? Math.min(p.z, q.z) : p.z + ((q.z - p.z) * (o - p.o)) / (q.o - p.o);
    if (low === null || z < low) low = z;
  }
  return low;
}

/**
 * The side slopes stop where something was graded in on top of them, as in the proposed surface: another object (c.later: its outlines), or the
 * pavement inside this road's own curb returns. So the cut slope of a through road does not stand across the mouth of a side road.
 * → (points of a slab, the builder it would go to) → the builder to draw it with
 */
function slopeBuilder(c, L) {
  const boxOf = (r) => { const xs = r.map((p) => p.x), ys = r.map((p) => p.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const returns = (c.cornerFill || []).filter((f) => f.fan?.length).map(({ fan }) => [fan[0][0], fan[0][1], ...fan.map((q) => q[2])]);
  const over = [...(c.later || []), ...returns].filter((r) => r?.length >= 3).map((r) => ({ box: boxOf(r), ring: r.map((p) => L(p.x, p.y, 0).slice(0, 2)) })), made = new Map();
  return (pts, to) => {
    const b = boxOf(pts), hit = over.filter(({ box }) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    if (!hit.length) return to;
    const key = hit.map((o) => over.indexOf(o)).join(), mine = made.get(to) || made.set(to, new Map()).get(to);
    if (!mine.has(key)) mine.set(key, hit.reduce((q, o) => clipBuilder(q, [o.ring], { hole: true }), to));
    return mine.get(key);
  };
}

/**
 * 0.10.1 #1977: where this road lies ON the road or pad it joins (both sections in the tie zone) that one is drawn, not this. The zone goes by the
 * centerline: on a skew one side of this road is past the other road's edge before its centerline is, and that corner is drawn, cut at the edge.
 * → (section, next section) → the builder for the stretch between them, or null: not drawn
 */
function stretchBuilder(B, roads, L) {
  const past = new Map();
  return (a, b) => {
    if (!a.tie || !b.tie) return B;
    if (a.tie.kind !== 'road' || a.tie.id !== b.tie.id) return null;
    if (!past.has(a.tie.id)) { const body = bodyOf((roads || []).find((r) => r.id === a.tie.id)); past.set(a.tie.id, body ? clipBuilder(B, [body.poly.map((q) => L(q.x, q.y, 0).slice(0, 2))], { hole: true }) : null); }
    return past.get(a.tie.id);
  };
}

/** At an end of the corridor: the face between the underside of the section and the existing ground. */
function endFace(B, sec, s, L, C, th, groundAt) {
  if (sec.tie) return 0;
  const A = side(sec, s), f = frame(sec, s), polys = (sec.comps?.[s] || []).map((c) => c.poly);
  let n = 0;
  for (let j = 1; j < A.length; j++) {
    const a = A[j - 1], b = A[j];
    if (![a, b].every((q) => fin(q.z)) || Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
    const depth = b.code !== 'DL' && b.layers?.length ? b.layers.reduce((d, l) => d + (Number(l.t) || 0), 0) : th;
    const pts = [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u;
      const low = f && b.code !== 'DL' && polys.length ? underside(polys, offsetOf(f, { x, y })) : null;
      return { x, y, low: low !== null && low < z ? low : z - depth, g: groundAt(x, y) };
    });
    for (let m = 1; m < pts.length; m++) {
      const p = pts[m - 1], q = pts[m];
      if (!fin(p.g) || !fin(q.g)) continue;
      const col = rgbOf(p.low + q.low > p.g + q.g ? C['cb:fill'] || COURSE_COLORS.fill : C['cb:cut'] || COURSE_COLORS.cut);
      n += quad(B, L(p.x, p.y, p.low), L(p.x, p.y, p.g), L(q.x, q.y, q.g), L(q.x, q.y, q.low), col, null);
    }
  }
  return n;
}

export function corridorBodyMesh(B, corridors, L, C, { k = 1, compColor = null, groundAt = null, roads = corridors } = {}) {
  let n = 0;
  const color = (c) => rgbOf(C['cb:' + c] || COURSE_COLORS[c] || COURSE_COLORS.other);
  const th = SLAB_M / k, eps = 0.02 / k;
  for (const c of corridors || []) {
    const secs = c.sections || [];
    if (secs.length < 2) continue;
    B.owner({ kind: 'alignment', id: c.id, name: c.name });
    const slopes = slopeBuilder(c, L), builderOf = stretchBuilder(B, roads, L);
    for (let i = 0; i + 1 < secs.length && n < MAX_BODY_TRIANGLES; i++) for (const s of ['L', 'R']) {
      const to = builderOf(secs[i], secs[i + 1]);
      if (!to) continue;
      const A = side(secs[i], s), Bs = side(secs[i + 1], s);
      const byCode = new Map(Bs.map((q, j) => [q.code, j]));
      const f = frame(secs[i], s), comps = secs[i].comps?.[s] || [];
      for (let j = 1; j < A.length; j++) {
        const jb = byCode.get(A[j].code), jb0 = byCode.get(A[j - 1].code);
        if (jb === undefined || jb0 === undefined) continue;
        const a0 = A[j - 1], a1 = A[j], b0 = Bs[jb0], b1 = Bs[jb];
        if (![a0, a1, b0, b1].every((q) => fin(q.z))) continue;
        if (a1.open && b1.open) { n += slab(to, L, a0, a1, b0, b1, 0, th, rgbOf(C.asphalt)); continue; }   // an opening for another road's mouth is pavement
        if (a1.code === 'DL') { n += slab(slopes([a0, a1, b0, b1], to), L, a0, a1, b0, b1, 0, th, color(a1.z - a0.z > 0 ? 'cut' : 'fill')); continue; }
        if (a1.layers?.length) {
          let d = 0;
          for (const ly of a1.layers) {
            const d0 = d; d += Number(ly.t) || 0;
            if (d > d0) n += slab(to, L, a0, a1, b0, b1, d0, d, isGravel(ly) ? color('gravel') : color(ly.course || 'other'));
          }
          if (d > 0) continue;
        }
        // drawn by the template's own components where one lies under this stretch; a slab where none does
        if (f && comps.length) {
          const o = (offsetOf(f, a0) + offsetOf(f, a1)) / 2, z = (a0.z + a1.z) / 2 - eps;
          if (comps.some((cp) => inRing(o, z, cp.poly.map((p) => [p.o, p.z])))) continue;
        }
        const col = rgbOf(partColor(a1.code, C));
        if (Math.hypot(a1.x - a0.x, a1.y - a0.y) < eps && Math.abs(a1.z - a0.z) > eps) n += quad(to, L(a0.x, a0.y, a0.z), L(a1.x, a1.y, a1.z), L(b1.x, b1.y, b1.z), L(b0.x, b0.y, b0.z), col, null);   // a curb face
        else n += slab(to, L, a0, a1, b0, b1, 0, th, col);
      }
    }
    // 0.12 SU.1937c: the pavement inside each curb return of a junction (corner polygon fans from junction-corner.js)
    for (const fill of c.cornerFill || []) for (const [a, b, d] of fill.fan || []) {
      const P = (q, dz = 0) => L(q.x, q.y, q.z - dz), col = rgbOf(C.asphalt);
      B.body?.();
      n += tri(B, P(a), P(b), P(d), col, true) + tri(B, P(a, th), P(d, th), P(b, th), col, false);
      for (const [p, q] of [[a, b], [b, d], [d, a]]) n += quad(B, P(p), P(p, th), P(q, th), P(q), col, null);
      B.close?.();
    }
    n += componentMesh(builderOf, c, L, C, MAX_BODY_TRIANGLES - n, compColor);
    if (groundAt) for (const s of ['L', 'R']) for (const sec of [secs[0], secs[secs.length - 1]]) n += endFace(B, sec, s, L, C, th, groundAt);
  }
  return n;
}

/**
 * s-3212: the closed shapes a corridor template names (its components: sec.comps, offsets and elevations in the section) as closed solids from
 * section to section. The offset runs out from the centreline along the side.
 */
function componentMesh(builderOf, c, L, C, room, compColor) {
  const secs = c.sections;
  let n = 0, B = null;
  const ring = (f, poly) => poly.map((p) => L(f.x + f.ux * p.o, f.y + f.uy * p.o, p.z));
  const centre = (pts) => pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
  // a triangle wound so that it faces away from `from`
  const out = (a, b, cc, col, from) => {
    const u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => cc[k] - a[k]);
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const away = nx * (a[0] - from[0]) + ny * (a[1] - from[1]) + nz * (a[2] - from[2]);
    n += away < 0 ? tri(B, a, cc, b, col, null) : tri(B, a, b, cc, col, null);
  };
  // the end face: the polygon cut into triangles in its own plane (offset, elevation)
  const cap = (pts, poly, col, from) => {
    const idx = triangulate(poly.map((p) => ({ x: p.o, y: p.z })));
    for (let i = 0; i < idx.length; i += 3) out(pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]], col, from);
  };
  const stretch = (i, s) => {
    const a = secs[i], b = secs[i + 1];
    if (!a || !b || !(B = builderOf(a, b))) return null;
    const A = a.comps?.[s] || [], Bc = b.compsBefore?.[s] || b.comps?.[s] || [];
    return { fa: frame(a, s), fb: frame(b, s), A, B: new Map(Bc.map((x) => [x.key, x])) };
  };
  for (const s of ['L', 'R']) {
    for (let i = 0; i + 1 < secs.length && n < room; i++) {
      const st = stretch(i, s);
      if (!st?.fa || !st.fb) continue;
      for (const p of st.A) {
        const q = st.B.get(p.key);
        if (!q || q.poly.length !== p.poly.length) continue;
        const col = rgbOf(compColor?.(p) || (isGravel(p) ? C['cb:gravel'] || COURSE_COLORS.gravel : null) || C['cb:' + p.kind] || COURSE_COLORS[p.kind] || COURSE_COLORS.other);
        const P = ring(st.fa, p.poly), Q = ring(st.fb, q.poly), mid = centre([...P, ...Q]);
        B.body?.();
        for (let k = 0; k < P.length; k++) { const m = (k + 1) % P.length; out(P[k], P[m], Q[m], col, mid); out(P[k], Q[m], Q[k], col, mid); }
        cap(P, p.poly, col, mid);   // closed from section to section
        cap(Q, q.poly, col, mid);
        B.close?.();
      }
    }
  }
  return n;
}
