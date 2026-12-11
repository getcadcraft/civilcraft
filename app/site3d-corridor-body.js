/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site3d-corridor-body.js: 0.14 FX.1020 (suggestion 2613). The parts of a corridor's template as bodies in the 3D view: each stretch of the section that has
 * pavement courses (assembly Courses: surface, binder, base, sub-base ...) drawn as a stack of slabs at true thickness, each course in its own color, and the side
 * slope (the daylight stretch) as a thin slab tinted cut or fill, with the end faces of both at the first and last section (the end conditions). No DOM, no three.js:
 * the same shape as roadMesh (site3d-landscape.js), which draws the top surface of the same stretches. Off by default in the Show menu (key cbodies): a long
 * corridor makes tens of thousands of triangles.
 *
 *   corridorBodyMesh(B, corridors, L, C, { k, roadTop })   → triangle count
 *     B = the scene's meshBuilder; corridors = site3d's input.corridors (sections with det points: x, y, z, code, layers); L(x, y, z) = project to local;
 *     C = colors; k = meters per project unit (the slope slab is 0.15 m); roadTop = the road surface is drawn too, so a course's own top is left out.
 */

export const COURSE_COLORS = { surface: '#34373b', binder: '#4a4d52', base: '#8f8b82', subbase: '#a79f8c', capping: '#b59f78', other: '#9a9a9a', cut: '#a07f58', fill: '#8aa05a' };
export const MAX_BODY_TRIANGLES = 400000;
const SLOPE_M = 0.15;   // the slab under a side slope, in meters

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const rgbOf = (hex) => { const v = parseInt(String(hex).replace('#', ''), 16) || 0; return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };

function side(sec, s) {
  if (sec.det?.[s]) return sec.det[s].map((q, i) => ({ x: q.x, y: q.y, z: q.z, code: i ? q.code : 'CL', layers: q.layers, ...(q.open ? { open: true } : {}) }));
  const a = sec[s];
  return a ? [{ ...a[0], code: 'CL' }, { ...a[1], code: 'EOP' }, { ...a[2], code: 'SH' }, { ...a[3], code: 'DL' }] : [];
}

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

export function corridorBodyMesh(B, corridors, L, C, { k = 1, roadTop = true } = {}) {
  let n = 0;
  const color = (c) => rgbOf(C['cb:' + c] || COURSE_COLORS[c] || COURSE_COLORS.other);
  for (const c of corridors || []) {
    const secs = c.sections || [];
    if (secs.length < 2) continue;
    B.owner({ kind: 'alignment', id: c.id, name: c.name });
    for (let i = 0; i + 1 < secs.length && n < MAX_BODY_TRIANGLES; i++) for (const s of ['L', 'R']) {
      if (secs[i].tie && secs[i + 1].tie) continue;
      const A = side(secs[i], s), Bs = side(secs[i + 1], s);
      const byCode = new Map(Bs.map((q, j) => [q.code, j]));
      const first = i === 0, last = i + 2 === secs.length;
      const P = (q, d = 0) => L(q.x, q.y, q.z - d);
      for (let j = 1; j < A.length; j++) {
        const jb = byCode.get(A[j].code), jb0 = byCode.get(A[j - 1].code);
        if (jb === undefined || jb0 === undefined || A[j].open) continue;
        const a0 = A[j - 1], a1 = A[j], b0 = Bs[jb0], b1 = Bs[jb];
        if (![a0, a1, b0, b1].every((q) => fin(q.z))) continue;
        let courses = null;
        if (a1.code === 'DL') {
          const col = color(a1.z - a0.z > 0 ? 'cut' : 'fill'), th = SLOPE_M / k;
          courses = [{ col, d0: 0, d1: th, top: true }];
        } else if (a1.layers?.length) {
          let d = 0;
          courses = a1.layers.map((ly, m) => { const d0 = d; d += Number(ly.t) || 0; return { col: color(ly.course || 'other'), d0, d1: d, top: m === 0 && !roadTop }; }).filter((x) => x.d1 > x.d0);
        }
        if (!courses?.length) continue;
        const next = A[j + 1], prior = A[j - 1], has = (q) => !!q && (q.code === 'DL' || !!q.layers?.length);
        const outer = a1.code === 'DL' || !next?.layers?.length;                       // the edge where the body ends
        const inner = j > 1 && !has(prior);   // its inner edge, when the stretch before it is bare
        const bottom = courses[courses.length - 1].d1;
        for (const cs of courses) {
          if (cs.top) n += quad(B, P(a0), P(a1), P(b1), P(b0), cs.col, true);
          if (cs === courses[courses.length - 1]) n += quad(B, P(a0, bottom), P(b0, bottom), P(b1, bottom), P(a1, bottom), cs.col, false);
          if (outer) n += quad(B, P(a1, cs.d0), P(a1, cs.d1), P(b1, cs.d1), P(b1, cs.d0), cs.col, null);   // the outer edge, standing
          if (inner) n += quad(B, P(a0, cs.d0), P(b0, cs.d0), P(b0, cs.d1), P(a0, cs.d1), cs.col, null);
          if (first) n += quad(B, P(a0, cs.d0), P(a0, cs.d1), P(a1, cs.d1), P(a1, cs.d0), cs.col, null);     // the end condition at the first section
          if (last) n += quad(B, P(b0, cs.d0), P(b1, cs.d0), P(b1, cs.d1), P(b0, cs.d1), cs.col, null);      // and at the last
        }
      }
    }
  }
  return n;
}
