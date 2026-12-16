/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words; the card writes them */
/**
 * ps-corners.js — may the corners of a wide flat part lift off the bed? No DOM, imports nothing; millimetres, Z up.
 * The faces lying on the bed (the thing's lowest triangles) give an outline. Only its outer rings count: a hole or an inward
 * corner does not pull up. A ring is sharp when it turns outward by about 60 degrees or more within CORNER_LENGTH, so a corner
 * rounded to a radius of 5 mm (about 46 degrees over that length) is not. The limits are a rule of thumb, not a measurement.
 *
 *   CORNER_LIMITS                  material key → longest span in mm that needs no brim; a material not named never warns
 *   footprint(tris) → { span, rings: [{ span, sharp }] }     span = the longest span of a sharp outer ring, 0 when there is none
 *   cornersMayLift(footprint, material) → boolean
 */
export const CORNER_LIMITS = { pla: 150, petg: 150, abs: 80 };
export const CORNER_LENGTH = 4;                       // mm of outline over which a turn is added up
export const CORNER_TURN = (59 * Math.PI) / 180;      // "about 60 degrees": a hexagon's corner counts
const FLAT = 0.05;                                    // mm above the lowest point that still lies on the bed
const SNAP = 1000;                                    // corners closer than 0.001 mm are one corner

export const cornersMayLift = (fp, material) => Object.prototype.hasOwnProperty.call(CORNER_LIMITS, material) && fp.span > CORNER_LIMITS[material];

export function footprint(tris) {
  const rings = outline(tris);
  const inside = (p, ring) => {
    let odd = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd;
    }
    return odd;
  };
  const boxes = rings.map(box);
  const out = [];
  rings.forEach((ring, i) => {
    // the middle of one side, so that rings touching in a corner are still told apart
    const p = [(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2];
    let depth = 0;
    for (let k = 0; k < rings.length; k++) if (k !== i && within(boxes[i], boxes[k]) && inside(p, rings[k])) depth++;
    if (depth % 2) return;   // a hole
    out.push({ span: diameter(ring), sharp: hasSharpCorner(ring) });
  });
  return { span: out.reduce((m, r) => (r.sharp && r.span > m ? r.span : m), 0), rings: out };
}

const box = (ring) => ring.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const within = (a, b) => a[0] >= b[0] - 1e-6 && a[1] >= b[1] - 1e-6 && a[2] <= b[2] + 1e-6 && a[3] <= b[3] + 1e-6;

/** The rings round the triangles that lie on the bed: the sides only one of them has. */
function outline(tris) {
  let low = Infinity;
  for (const t of tris) for (const p of t) if (p[2] < low) low = p[2];
  const ids = new Map(), points = [];
  const id = (p) => {
    const key = Math.round(p[0] * SNAP) + ',' + Math.round(p[1] * SNAP);
    let i = ids.get(key);
    if (i === undefined) { i = points.length; ids.set(key, i); points.push([p[0], p[1]]); }
    return i;
  };
  const sides = new Map();   // "a,b" → times it is there, a < b
  const toggle = (a, b) => { if (a === b) return; const k = a < b ? a + ',' + b : b + ',' + a; sides.set(k, (sides.get(k) || 0) + 1); };
  for (const t of tris) {
    if (t[0][2] - low > FLAT || t[1][2] - low > FLAT || t[2][2] - low > FLAT) continue;
    const a = id(t[0]), b = id(t[1]), c = id(t[2]);
    const area = (points[b][0] - points[a][0]) * (points[c][1] - points[a][1]) - (points[b][1] - points[a][1]) * (points[c][0] - points[a][0]);
    if (Math.abs(area) < 1e-9) continue;
    toggle(a, b); toggle(b, c); toggle(c, a);
  }
  let open = [...sides].filter(([, n]) => n % 2).map(([k]) => k.split(',').map(Number));
  open = mend(open, points);
  const at = new Map();
  open.forEach((s, i) => { for (const v of s) { let l = at.get(v); if (!l) at.set(v, (l = [])); l.push(i); } });
  const used = new Array(open.length).fill(false), rings = [];
  for (let first = 0; first < open.length; first++) {
    if (used[first]) continue;
    used[first] = true;
    const ring = [open[first][0]];
    let v = open[first][1];
    while (v !== ring[0]) {
      ring.push(v);
      const next = at.get(v).find((i) => !used[i]);
      if (next === undefined) break;
      used[next] = true;
      v = open[next][0] === v ? open[next][1] : open[next][0];
    }
    if (v === ring[0] && ring.length > 2) rings.push(ring.map((i) => points[i]));
  }
  return rings;
}

/**
 * A mesh may meet one long side with two short ones (a T joint): the long side is cut where another loose corner lies on it, and
 * what is then there twice goes. Only for outlines small enough to compare corner by corner.
 */
function mend(sides, points) {
  const loose = [...new Set(sides.flat())];
  if (loose.length > 3000) return sides;
  const count = new Map();
  let cut = false;
  for (const [a, b] of sides) {
    const p = points[a], q = points[b], dx = q[0] - p[0], dy = q[1] - p[1], len2 = dx * dx + dy * dy;
    const on = [];
    for (const v of loose) {
      if (v === a || v === b) continue;
      const u = ((points[v][0] - p[0]) * dx + (points[v][1] - p[1]) * dy) / len2;
      if (u <= 0 || u >= 1) continue;
      if (Math.abs((points[v][0] - p[0]) * dy - (points[v][1] - p[1]) * dx) / Math.sqrt(len2) < 2 / SNAP) on.push([u, v]);
    }
    if (on.length) cut = true;
    const chain = [a, ...on.sort((x, y) => x[0] - y[0]).map((x) => x[1]), b];
    for (let i = 1; i < chain.length; i++) {
      const k = Math.min(chain[i - 1], chain[i]) + ',' + Math.max(chain[i - 1], chain[i]);
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  return cut ? [...count].filter(([, n]) => n % 2).map(([k]) => k.split(',').map(Number)) : sides;
}

/** The longest distance between two points of a ring: between two corners of its convex hull. */
function diameter(ring) {
  const s = ring.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  let hull = [...half(s), ...half(s.slice().reverse())];
  if (hull.length > 2000) { const step = Math.ceil(hull.length / 2000); hull = hull.filter((_, i) => i % step === 0); }
  let best = 0;
  for (let i = 0; i < hull.length; i++) for (let j = i + 1; j < hull.length; j++) {
    const d = (hull[i][0] - hull[j][0]) ** 2 + (hull[i][1] - hull[j][1]) ** 2;
    if (d > best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * Each corner's turn is spread over the outline next to it (half of each side, at most half of CORNER_LENGTH), so a circle or a
 * rounding made of short straight pieces reads as the curve it stands for; then the most turn found within CORNER_LENGTH counts.
 */
function hasSharpCorner(ring) {
  const n = ring.length, len = [];
  let area = 0, total = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    len.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    total += len[i];
    area += a[0] * b[1] - a[1] * b[0];
  }
  if (total <= CORNER_LENGTH * 2) return false;
  const side = Math.sign(area), parts = [];   // [from, to, turn] along the outline, outward turns positive
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n];
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * side;
    if (Math.abs(turn) > 1e-6) parts.push([s - Math.min(len[(i + n - 1) % n] / 2, CORNER_LENGTH / 2), s + Math.min(len[i] / 2, CORNER_LENGTH / 2), turn]);
    s += len[i];
  }
  const m = parts.length;
  const part = (k) => { const p = parts[((k % m) + m) % m], shift = Math.floor(k / m) * total; return [p[0] + shift, p[1] + shift, p[2]]; };
  const sum = (from) => {
    const to = from + CORNER_LENGTH;
    let got = 0;
    // parts do not overlap and are in order: start one lap back and stop past the window
    let lo = 0, hi = m;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (parts[mid][1] <= from) lo = mid + 1; else hi = mid; }
    for (let k = lo - (from < parts[0][1] ? m : 0); k < lo + 2 * m; k++) {
      const [a, b, turn] = part(k);
      if (a >= to) break;
      const share = (Math.min(b, to) - Math.max(a, from)) / (b - a);
      if (share > 0) got += turn * share;
    }
    return got;
  };
  // the most lies where the window starts or ends at the start or end of a part
  for (const [a, b] of parts) {
    for (const from of [a, b, a - CORNER_LENGTH, b - CORNER_LENGTH]) {
      const f = ((from % total) + total) % total;
      if (sum(f) >= CORNER_TURN) return true;
    }
  }
  return false;
}
