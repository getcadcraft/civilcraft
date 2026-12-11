/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-register.js — line a job up with a printed sheet from two marks (MW.104). DOM-free, import-free.
 *
 * Two marks of the drawing (a1, a2, mm) and the places of the same two marks on the machine (b1, b2, mm from the work zero) give
 * a turn and a move, and with `scale` a stretch of the same size both ways: p → b1 + s × R(θ) × (p − a1), θ = the direction
 * b1→b2 less the direction a1→a2. Without scale the first mark lands exactly and the second lies on the measured line.
 *
 *   registerFit(a1, a2, b1, b2, scale) → { ok: true, angle (deg), drawn, measured (mm), percent (measured against drawn), s,
 *       a1, a2, b1, b2, map({x, y}) → {x, y}, unmap(…) the way back }  or  { ok: false, code: 'too-close' | 'same-place' }
 *   registerComments(fit) → [text]       the lines the G-code header carries
 *   markPoints(shapes) → [{ x, y }]      what a pick on the preview can take: ends and corners of outlines, centres of arcs and
 *       circles, the middle of a small closed outline (a dot), the crossing of two short lines (a cross)
 *   nearestPoint(points, at, within) → { x, y } | null
 */
export const MIN_DRAWN = 20;       // mm between the drawn marks: closer ones turn a small reading error into a large angle
export const MIN_MEASURED = 1;     // mm between the two places
export const SMALL = 15;           // mm: a closed outline no larger than this is a mark, taken by its middle
const ARM = 20;                    // mm: the longest line that can be an arm of a drawn cross

export function registerFit(a1, a2, b1, b2, scale = false) {
  const ux = a2[0] - a1[0], uy = a2[1] - a1[1], vx = b2[0] - b1[0], vy = b2[1] - b1[1];
  const drawn = Math.hypot(ux, uy), measured = Math.hypot(vx, vy);
  if (!(drawn >= MIN_DRAWN)) return { ok: false, code: 'too-close', drawn, measured };
  if (!(measured >= MIN_MEASURED)) return { ok: false, code: 'same-place', drawn, measured };
  const dot = ux * vx + uy * vy, cross = ux * vy - uy * vx, n = Math.hypot(dot, cross);
  // marks in line with their places (and quarter turns) come out exact
  let c = dot / n, sn = cross / n;
  if (Math.abs(sn) < 1e-15) { sn = 0; c = Math.sign(c); }
  if (Math.abs(c) < 1e-15) { c = 0; sn = Math.sign(sn); }
  const s = scale ? measured / drawn : 1;
  const map = (p) => { const x = p.x - a1[0], y = p.y - a1[1]; return { x: b1[0] + s * (c * x - sn * y), y: b1[1] + s * (sn * x + c * y) }; };
  const unmap = (q) => { const x = (q.x - b1[0]) / s, y = (q.y - b1[1]) / s; return { x: a1[0] + c * x + sn * y, y: a1[1] - sn * x + c * y }; };
  return { ok: true, angle: Math.atan2(cross, dot) * 180 / Math.PI, drawn, measured, percent: (measured / drawn - 1) * 100, s, a1, a2, b1, b2, map, unmap };
}

export function registerComments(fit) {
  const n = (v) => String(Math.round(v * 1000) / 1000);
  /* i18n-ignore-start: comment lines inside the G-code file, always English */
  return [
    'lined up with two marks: turned ' + n(fit.angle) + ' deg, scale ' + (Math.round(fit.s * 1e6) / 1e6),
    'mark 1 at X' + n(fit.b1[0]) + ' Y' + n(fit.b1[1]) + ', mark 2 at X' + n(fit.b2[0]) + ' Y' + n(fit.b2[1]),
    'X0 Y0 is the work zero the two places were measured from',
  ];
  /* i18n-ignore-end */
}

/** The centre of the arc from p to q with bulge b (tan of a quarter of its sweep). */
function arcCentre(p, q, b) {
  const ch = Math.hypot(q.x - p.x, q.y - p.y);
  if (!(ch > 1e-12)) return null;
  const d = ch * (1 - b * b) / (4 * b);             // from the chord's middle, to the left of p → q
  return { x: (p.x + q.x) / 2 - (q.y - p.y) / ch * d, y: (p.y + q.y) / 2 + (q.x - p.x) / ch * d };
}

export function markPoints(shapes) {
  const out = [], short = [];
  for (const sh of shapes || []) {
    const closed = sh.closed !== false;
    for (const path of sh.loops || []) {
      if (!Array.isArray(path) || path.length < 2) continue;
      const centres = [];
      for (let i = 0; i < (closed ? path.length : path.length - 1); i++) {
        if (!path[i].b) continue;
        const c = arcCentre(path[i], path[(i + 1) % path.length], path[i].b);
        if (c) centres.push(c);
      }
      // a whole circle is two half arcs: its two joints are not corners of anything
      if (closed && path.length === 2 && Math.abs(Math.abs(path[0].b || 0) - 1) < 1e-9 && Math.abs(Math.abs(path[1].b || 0) - 1) < 1e-9) { out.push(centres[0]); continue; }
      if (closed) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of path) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
        if (x1 - x0 <= SMALL && y1 - y0 <= SMALL) { out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }); continue; }
      }
      out.push(...centres);
      if (!closed && path.length === 2 && !path[0].b && Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y) <= ARM) { short.push({ a: path[0], b: path[1], x0: Math.min(path[0].x, path[1].x), x1: Math.max(path[0].x, path[1].x), crossed: false }); continue; }
      for (const p of path) out.push({ x: p.x, y: p.y });
    }
  }
  // two short lines that cross near the middle of both are one cross: it counts by the crossing, not by its four ends
  short.sort((p, q) => p.x0 - q.x0);
  for (let i = 0; i < short.length; i++) {
    const l = short[i], rx = l.b.x - l.a.x, ry = l.b.y - l.a.y;
    for (let j = i + 1; j < short.length && short[j].x0 <= l.x1 + 1e-9; j++) {
      const m = short[j], sx = m.b.x - m.a.x, sy = m.b.y - m.a.y, den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-9) continue;
      const u = ((m.a.x - l.a.x) * sy - (m.a.y - l.a.y) * sx) / den, v = ((m.a.x - l.a.x) * ry - (m.a.y - l.a.y) * rx) / den;
      if (u < 0.2 || u > 0.8 || v < 0.2 || v > 0.8) continue;
      l.crossed = m.crossed = true;
      out.push({ x: l.a.x + rx * u, y: l.a.y + ry * u });
    }
  }
  for (const l of short) if (!l.crossed) out.push({ x: l.a.x, y: l.a.y }, { x: l.b.x, y: l.b.y });
  return out;
}

export function nearestPoint(points, at, within) {
  let best = null, bd = within;
  for (const p of points) { const d = Math.hypot(p.x - at.x, p.y - at.y); if (d <= bd) { bd = d; best = p; } }
  return best;
}

/** MW.104: where "Add two marks" puts its crosses: two opposite corners of the job's box (mm: { x0, y0, x1, y1 }), moved out by `out` mm (default 10). */
export function markPlaces(box, out = 10) {
  return [[box.x0 - out, box.y0 - out], [box.x1 + out, box.y1 + out]];
}
