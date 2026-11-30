/* SPDX-License-Identifier: Apache-2.0 */
/**
 * adopt.js — doors and windows a person drew on the dome with BimCraft's own Door and Window tools become the generator's openings (0.12.1 DOME.13, lane bimnative).
 * Host-free; millimetres. The host reads the doors and windows hosted on BimCraft walls (position along the wall, width, height, sill) and hands them here; this says
 * which count as part of the SHELL (a door or window on one of this dome's own stem walls: it gets the arched head and the frame through `openingFromHosted`) and which
 * do not (the customer's rule: a door or window on a wall INSIDE the shell, such as an interior partition or the entry's flat front wall, gets no arch and is not adopted:
 * only counted).
 *
 *   wallPoint(wall, s)                 the plan point s mm along a wall { a, b, bulge } (an arc for a bulge: BimCraft's `Bulge` = tan(a quarter of the angle swept, + counter-clockwise))
 *   classifyHosted(list, ctx)          → { adopt: [opening + adopted], flat, inside, already }
 */
import { openingFromHosted } from './openings.js';

/** The plan point `s` along the wall from its start (arc length for a curved wall), `off` to its left (BimCraft's wallGeom.at). */
export function wallPoint(wall, s, off = 0) {
  const a = wall.a, b = wall.b, dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy) || 1e-9, bg = Number(wall.bulge) || 0;
  if (!(Math.abs(bg) > 1e-9)) return [a[0] + (dx / c) * s - (dy / c) * off, a[1] + (dy / c) * s + (dx / c) * off];
  const theta = 4 * Math.atan(bg), nl = [-dy / c, dx / c], h = (bg * c) / 2, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const mid = [m[0] - nl[0] * h, m[1] - nl[1] * h], R = ((c / 2) ** 2 + h * h) / (2 * Math.abs(h)), sg = Math.sign(theta);
  const C = [mid[0] + nl[0] * R * sg, mid[1] + nl[1] * R * sg], a0 = Math.atan2(a[1] - C[1], a[0] - C[0]), f = a0 + (sg * s) / R, r = R - off * sg;
  return [C[0] + r * Math.cos(f), C[1] + r * Math.sin(f)];
}

/**
 * list: [{ guid, kind: 'door' | 'window', width, height, sill, offset (the opening's near edge along its wall), wall: { a, b, bulge, job, key } }]
 * ctx: { job (this dome's Job), at: [x, y] (the dome's axis in the model), radius (the dome's outer radius at the floor), adopted: [GlobalId…] (already in the design) }.
 * A door or window is the SHELL's when its wall is one of this dome's stem walls (key stemwall…); the entry's flat front wall (another wall of this dome) and any wall whose
 * middle is inside the dome's radius are counted, never adopted.
 */
export function classifyHosted(list, ctx) {
  const out = { adopt: [], flat: 0, inside: 0, already: 0 }, at = ctx.at || [0, 0], seen = new Set(ctx.adopted || []);
  for (const h of list || []) {
    const wl = h.wall || {};
    if (wl.job === ctx.job && /^stemwall/.test(String(wl.key || ''))) {
      if (seen.has(h.guid)) { out.already++; continue; }
      const p = wallPoint(wl, (Number(h.offset) || 0) + (Number(h.width) || 0) / 2);
      const o = openingFromHosted({ x: p[0] - at[0], y: p[1] - at[1], width: h.width, height: h.height, sill: h.sill, kind: h.kind });
      if (!o) continue;
      out.adopt.push({ ...o, ...(typeof h.guid === 'string' && /^[0-9A-Za-z_$]{22}$/.test(h.guid) ? { adopted: h.guid } : {}) });
    } else if (wl.job === ctx.job) out.flat++;
    else {
      const p = wallPoint(wl, wl.a && wl.b ? Math.hypot(wl.b[0] - wl.a[0], wl.b[1] - wl.a[1]) / 2 : 0);
      if (Math.hypot(p[0] - at[0], p[1] - at[1]) < (ctx.radius || 0)) out.inside++;
    }
  }
  return out;
}
