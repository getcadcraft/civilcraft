/* SPDX-License-Identifier: Apache-2.0 */
/**
 * inlay.js — a pocket and a plug that fit each other, from one outline and one V-bit (lib/carve, MW.51). DOM-free. Millimetres.
 *   inlay(loops, { angle, pocketDepth, startDepth, glueGap, margin, plugExtra, clear, tol, res }) → { pocket: { ops, stats }, plug: { ops, stats }, fit }
 *   fit = { seats, gapGlue, gapSaw, plugDepth, warnings: [{ key, x, y, w, need }] }
 *
 * The sums (t = tan(angle / 2), the bit's half angle). A V-bit cutting a region whose edge is the outline leaves a wall that leans away from the
 * edge by t per mm of depth.
 *   Pocket   cut inside the outline to pocketDepth P: at depth z the opening is the outline moved IN by z·t (the opening at the surface is the outline itself).
 *   Plug     cut in the plug stock OUTSIDE its outline (the region between the outline and a rectangle `margin` beyond it): at distance d from the carved
 *            face the plug is the face outline moved OUT by d·t, so it widens toward its back at the same slope as the pocket narrows toward its floor.
 *   Seating  the plug goes in face down. At distance d from its face it sits at pocket depth zf − d (zf = how deep the face goes), where the pocket's opening is
 *            outline − (zf − d)·t, the plug's face outline moved out by d·t is  face + d·t. They are equal for every d when
 *                 face = outline − zf·t.
 *            So the plug's face is cut to the outline moved IN by startDepth·t (zf = startDepth): then at startDepth below its face the plug is exactly as wide
 *            as the pocket's opening at the surface (acceptance 2), and the face sits startDepth below the board surface (the saw gap, fit.gapSaw).
 *   Glue     under the face there is P − startDepth of pocket left: fit.gapGlue. `glueGap` is the least gap wanted; less is refused ("bottoms out", and
 *            startDepth > P bottoms out for any glueGap).
 *   Depth    the plug is cut to plugDepth = startDepth + plugExtra (1 mm default) so the flank goes on a little past the pocket's opening; the stock must be that thick plus what is left to saw off.
 *   Mirror   the plug is cut face down, so the outline is mirrored left to right about the middle of its bounds, and the plug is cut in the same x, y as the pocket.
 *   Holes    vcarve() takes loops with the even-odd rule, so the carved region is passed as [rectangle, plug face loops…]: the rectangle minus the plug is
 *            filled; a ring's inner loop nests inside its outer loop and so is carved (the plug is a ring).
 *   Too narrow  where the outline's half width is below startDepth·t the pocket does not reach startDepth and the plug face has no material: such a part is listed with a point.
 */
import { vcarve, V_DEFAULTS } from './vcarve.js';
import { makeField, at } from './field.js';
import { medialAxis } from './ridge.js';
import { contours } from './contour.js';
import { simplify, bounds } from './geom.js';

export const INLAY_DEFAULTS = { angle: 60, pocketDepth: 3, startDepth: 2.5, glueGap: 0.5, margin: 10, plugExtra: 1 };
const fail = (key, params = {}) => Object.assign(new Error(key), { key, params });

/** Parts of the outline narrower than `need` (half width, mm): the axis' stretches below it that have wider ground on both sides, or run long. → [{ x, y, w }] */
function narrowParts(F, need) {
  const found = [];
  for (const a of medialAxis(F)) {
    const pts = a.pts.map((p) => [p[0], p[1], at(F, p[0], p[1])]);
    let i = 0;
    while (i < pts.length) {
      if (pts[i][2] >= need) { i++; continue; }
      let j = i;
      while (j + 1 < pts.length && pts[j + 1][2] < need) j++;
      let len = 0;
      for (let k = i + 1; k <= j; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      const inner = i > 0 && j < pts.length - 1;
      if (inner || len > 4 * need) {
        let m = pts[i][2]; for (let k = i; k <= j; k++) m = Math.min(m, pts[k][2]);
        const mid = pts[Math.floor((i + j) / 2)];
        found.push({ x: mid[0], y: mid[1], w: 2 * m });
      }
      i = j + 1;
    }
  }
  // one entry per place: stretches whose points lie within a couple of bit radii are the same neck
  const out = [];
  for (const f of found) if (!out.some((o) => Math.hypot(o.x - f.x, o.y - f.y) < Math.max(2, 2 * need))) out.push(f);
  return out;
}

export function inlay(loops, o = {}) {
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
  const angle = num(o.angle, INLAY_DEFAULTS.angle), P = num(o.pocketDepth, INLAY_DEFAULTS.pocketDepth), S = num(o.startDepth, INLAY_DEFAULTS.startDepth);
  const g = num(o.glueGap, INLAY_DEFAULTS.glueGap), margin = num(o.margin, INLAY_DEFAULTS.margin), extra = Math.max(0, num(o.plugExtra, INLAY_DEFAULTS.plugExtra));
  const closed = (loops || []).filter((l) => Array.isArray(l) && l.length >= 3);
  if (!closed.length) throw fail('carve.err.noshape');
  if (!(angle > 5 && angle < 170)) throw fail('carve.err.inlay.angle');
  if (!(P > 0) || !(S > 0)) throw fail('carve.err.inlay.depth');
  if (g < 0) throw fail('carve.err.inlay.glue', { glue: g });
  if (S > P) throw fail('carve.err.inlay.bottom', { start: S, pocket: P });
  if (P - S < g - 1e-9) throw fail('carve.err.inlay.gap', { start: S, pocket: P, gap: round(P - S), glue: g });
  const t = Math.tan((angle * Math.PI) / 360), D = S + extra, inset = S * t;
  if (!(margin >= 2 * D * t)) throw fail('carve.err.inlay.margin', { margin, need: round(2 * D * t) });
  const clear = { ...V_DEFAULTS.clear, ...(o.clear || {}) };

  const pocket = vcarve(closed, { angle, maxDepth: P, clear, tol: o.tol, res: o.res });
  const warnings = narrowParts(pocket.field, inset).map((n) => ({ key: 'carve.warn.inlay.neck', x: round(n.x), y: round(n.y), w: round(n.w), need: round(2 * inset) }));

  // the plug: the outline mirrored, moved in by startDepth·t, then the stock around it
  const b = bounds(closed), cx = b.x0 + b.x1;
  const mirrored = closed.map((l) => l.map((p) => [cx - p[0], p[1]]));
  const F = makeField(mirrored, { res: o.res });
  if (!(F.max > inset)) throw fail('carve.err.inlay.vanish', { start: S });
  const faces = contours(F.dist, F.w, F.h, inset, { x0: F.x0, y0: F.y0, res: F.res }).filter((c) => c.closed).map((c) => simplify(c.pts.concat([c.pts[0]]), 0.005).slice(0, -1));
  const rect = [[b.x0 - margin, b.y0 - margin], [b.x1 + margin, b.y0 - margin], [b.x1 + margin, b.y1 + margin], [b.x0 - margin, b.y1 + margin]];
  const plug = vcarve([rect, ...faces], { angle, maxDepth: D, clear, tol: o.tol, res: o.res });
  const gapGlue = round(P - S), gapSaw = round(S);
  return {
    pocket: { ops: pocket.ops, stats: pocket.stats },
    plug: { ops: plug.ops, stats: { ...plug.stats, bounds: plug.stats.bounds, face: bounds(faces), mirror: cx } },
    fit: { seats: true, gapGlue, gapSaw, plugDepth: round(D), inset: round(inset), warnings },
  };
}
const round = (v) => Math.round(v * 1000) / 1000;
