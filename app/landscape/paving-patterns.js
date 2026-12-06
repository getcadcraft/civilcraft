/* SPDX-License-Identifier: Apache-2.0 */
/**
 * paving-patterns.js — more paving patterns for the Landscape workspace (0.13 FX.721). No DOM. Our own layouts. Each one writes the
 * joint lines of a unit layout over a box in the paving's own frame (x along the courses, y across them); hardscape.js turns them and
 * clips them to the paving. All are the same every time (the random ones use a seeded generator keyed to the course, so a redraw,
 * a turn of the angle or a move of the corner never reshuffles the stones).
 *
 *   NEW_KINDS = ['bond3', 'basketweave', 'ashlar', 'flagstone', 'setts', 'hexagon']
 *   pavingSegments(kind, { x0, y0, x1, y1, w, l, joint }, add) → true | false      add(a, b) takes {x, y} points, false = the cap is reached
 *     w, l = a unit's width and length in project units, joint = the gap between units
 */
export const NEW_KINDS = ['bond3', 'basketweave', 'ashlar', 'flagstone', 'setts', 'hexagon'];

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash2 = (i, j) => { let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const P = (x, y) => ({ x, y });
const line = (add, x1, y1, x2, y2) => add(P(x1, y1), P(x2, y2));

export function pavingSegments(kind, { x0, y0, x1, y1, w, l, joint }, add) {
  const W = w + joint, Lg = l + joint;
  const eps = 1e-9 * Math.max(1, x1 - x0, y1 - y0);
  if (kind === 'bond3') {   // running bond with each course moved a third of a unit
    for (let k = 1; y0 + k * W < y1 - eps; k++) if (!line(add, x0, y0 + k * W, x1, y0 + k * W)) return false;
    for (let row = 0; y0 + row * W < y1 - eps; row++) {
      const y = y0 + row * W, shift = (row % 3) * Lg / 3;
      for (let k = 0; x0 + shift + k * Lg < x1 - eps; k++) { const x = x0 + shift + k * Lg; if (x > x0 + eps && !line(add, x, y, x, y + W)) return false; }
    }
    return true;
  }
  if (kind === 'basketweave') {   // square blocks of two units, the pairs turning a quarter turn from block to block
    const S = Lg;
    for (let k = 1; y0 + k * S < y1 - eps; k++) if (!line(add, x0, y0 + k * S, x1, y0 + k * S)) return false;
    for (let k = 1; x0 + k * S < x1 - eps; k++) if (!line(add, x0 + k * S, y0, x0 + k * S, y1)) return false;
    for (let j = 0; y0 + j * S < y1 - eps; j++) for (let i = 0; x0 + i * S < x1 - eps; i++) {
      const bx = x0 + i * S, by = y0 + j * S;
      const ok = (i + j) % 2 === 0 ? line(add, bx, by + S / 2, bx + S, by + S / 2) : line(add, bx + S / 2, by, bx + S / 2, by + S);
      if (!ok) return false;
    }
    return true;
  }
  if (kind === 'ashlar') {   // coursed ashlar: courses of three heights, blocks of random lengths (the same for a course every time)
    const heights = [W, W * 1.5, W * 2];
    let y = y0;
    for (let row = 0; y < y1 - eps; row++) {
      const h = heights[row % 3];
      if (row > 0 && !line(add, x0, y, x1, y)) return false;
      const rnd = seeded(row * 7919 + 11), lens = Array.from({ length: 7 }, () => Lg * (0.6 + rnd() * 0.9)), period = lens.reduce((a, b) => a + b, 0);
      let x = (Math.floor(x0 / period) - 1) * period, k = 0;   // from a fixed place along the course, so the blocks do not shift when the box changes
      for (; x < x1 + period; k++) {
        x += lens[k % 7];
        if (x > x0 + eps && x < x1 - eps && !line(add, x, y, x, Math.min(y + h, y1))) return false;
      }
      y += h;
    }
    return true;
  }
  if (kind === 'setts') {   // small square setts in staggered rows, each one's outline
    const s = Math.max(w, joint * 2), step = s + joint;
    for (let row = Math.floor(y0 / step) - 1; row * step < y1; row++) {
      const off = (row % 2 ? step / 2 : 0);
      for (let col = Math.floor((x0 - off) / step) - 1; col * step + off < x1; col++) {
        const x = col * step + off, y = row * step;
        if (x + s < x0 || x > x1 || y + s < y0 || y > y1) continue;
        const c = [P(x, y), P(x + s, y), P(x + s, y + s), P(x, y + s)];
        for (let e = 0; e < 4; e++) if (!add(c[e], c[(e + 1) % 4])) return false;
      }
    }
    return true;
  }
  if (kind === 'hexagon') {   // flat-topped hexagons: each draws its top and two left edges, so every edge is drawn once
    const r = Lg / 2, hh = Math.sqrt(3) / 2 * r;
    for (let i = Math.floor((x0 - r * 2) / (1.5 * r)); i * 1.5 * r < x1 + r; i++) {
      for (let j = Math.floor((y0 - 2 * hh) / (2 * hh)) - 1; j * 2 * hh < y1 + hh; j++) {
        const cx = i * 1.5 * r, cy = (j + (((i % 2) + 2) % 2) * 0.5) * 2 * hh;
        const v = [P(cx + r, cy), P(cx + r / 2, cy + hh), P(cx - r / 2, cy + hh), P(cx - r, cy), P(cx - r / 2, cy - hh), P(cx + r / 2, cy - hh)];
        if (cx + r < x0 || cx - r > x1 || cy + hh < y0 || cy - hh > y1) continue;
        for (const e of [[1, 2], [2, 3], [3, 4]]) if (!add(v[e[0]], v[e[1]])) return false;
      }
    }
    return true;
  }
  if (kind === 'flagstone') {   // irregular flagstones: a grid of corners moved by a fixed amount each, every corner joined right and up
    const S = Lg * 1.2, J = 0.32 * S;
    const pt = (i, j) => P(i * S + (hash2(i, j) - 0.5) * 2 * J, j * S + (hash2(j + 977, i - 313) - 0.5) * 2 * J);
    for (let j = Math.floor(y0 / S) - 1; j * S < y1 + S; j++) for (let i = Math.floor(x0 / S) - 1; i * S < x1 + S; i++) {
      const a = pt(i, j);
      if (a.x < x0 - S || a.x > x1 + S || a.y < y0 - S || a.y > y1 + S) continue;
      if (!add(a, pt(i + 1, j))) return false;
      if (!add(a, pt(i, j + 1))) return false;
    }
    return true;
  }
  return true;
}
