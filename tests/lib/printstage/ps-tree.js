/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ps-tree.js — tree supports for our slicer (roadmap MW.759). No DOM.
 *
 * Worked out layer by layer from the top down, on the slicer's own cuts of the part:
 *   - where a layer hangs over the one two below it, contact points are set round the edge of the hanging area and on a grid inside it;
 *   - each point starts a thin round branch one layer under the overhang (that empty layer is the gap that lets it break off);
 *   - on every lower layer a branch may step sideways by at most 40 degrees from upright: towards its nearest neighbour, and out of the way
 *     of the part (a gap of 1.2 line widths). Branches that meet become one, thicker branch;
 *   - a branch goes down to the bed. One with no way round lands on the part under it.
 *
 *   treeSupports({ CS, cuts, job, keep, pause }) → Promise<{ region: (CrossSection|null)[], held: (CrossSection|null)[] }>
 *     cuts: the part's cross-section of every layer; keep(c) registers a CrossSection for the caller to delete.
 *     region[l]: the branches printed on layer l, clear of the part. held[l]: what the contact points on layer l hold up (for bridge detection).
 */
const SPACING = 3;        // mm between contact points
const MAX_POINTS = 1500;  // a larger overhang gets a wider grid
const LEAN = 40;          // degrees from upright a branch may run
const MAX_R = 4;          // mm, the thickest trunk
const TAPER = 0.015;      // radius gained per mm down from the contact points
const REACH = 25;         // mm, how far a branch looks for a neighbour to join

/** Even-odd: is (x, y) inside the polygons? */
function inside(polys, x, y) {
  let in_ = false;
  for (const p of polys) {
    if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) continue;
    const q = p.pts;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      if ((q[i][1] > y) !== (q[j][1] > y) && x < q[i][0] + (y - q[i][1]) / (q[j][1] - q[i][1]) * (q[j][0] - q[i][0])) in_ = !in_;
    }
  }
  return in_;
}
const boxed = (cs) => cs.toPolygons().map((pts) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { pts, x0, y0, x1, y1 };
});

/** The nearest point of the polygons' edges to (x, y), pushed a hair past it (away from where we came). */
function exit(polys, x, y) {
  let bd = Infinity, bx = x, by = y;
  for (const { pts } of polys) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0], ay = pts[j][1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
    const px = ax + t * dx, py = ay + t * dy, d = (px - x) ** 2 + (py - y) ** 2;
    if (d < bd) { bd = d; bx = px; by = py; }
  }
  const d = Math.sqrt(bd);
  return d > 1e-9 ? [bx + (bx - x) / d * 0.02, by + (by - y) / d * 0.02] : [bx, by];
}

const circle = (x, y, r, n) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });

export async function treeSupports({ CS, cuts, job, keep, pause = async () => {} }) {
  const count = cuts.length, H = job.layer, W = job.nozzle * 1.1, gap = W * 1.2, tip = Math.max(0.65, W * 1.5), step = H * Math.tan(LEAN * Math.PI / 180);
  const region = new Array(count).fill(null), held = new Array(count).fill(null);
  const bed = keep(new CS([[[0, 0], [job.bed[0], 0], [job.bed[0], job.bed[1]], [0, job.bed[1]]]]));   // a branch or its foot never leaves it

  // what hangs: layer l + 1 beyond what layer l holds up
  const fresh = new Array(count).fill(null);
  let total = 0;
  for (let l = count - 2; l >= 0; l--) {
    await pause(count - l, 'supports');
    const under = keep(cuts[l].offset(Math.max(W, H * 0.9), 'Miter'));
    const f = keep(cuts[l + 1].subtract(under));
    const a = f.isEmpty() ? 0 : f.area();
    if (a > W * W * 0.5) { fresh[l] = f; total += a; }
  }
  const spacing = Math.max(SPACING, Math.sqrt(total / MAX_POINTS));

  // contact points already set, on a grid of cells, so that a slope does not get a new forest on every layer
  const cells = new Map(), near = spacing * 0.9, window_ = Math.ceil(spacing / H);
  const key = (x, y) => Math.floor(x / spacing) + ',' + Math.floor(y / spacing);
  const taken = (x, y, l) => {
    const i = Math.floor(x / spacing), j = Math.floor(y / spacing);
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const p of cells.get(u + ',' + v) || []) {
      if (p.l - l <= window_ && (p.x - x) ** 2 + (p.y - y) ** 2 < near * near) return true;
    }
    return false;
  };

  let nodes = [];
  const forbidden = new Map();   // per layer: radius class → the part grown by that radius and the gap
  let ownPolys = null;
  const zone = (l, r) => {
    const k = Math.ceil(r * 2) / 2;
    let z = forbidden.get(k);
    if (!z) forbidden.set(k, z = boxed(keep(cuts[l].offset(gap + k, 'Round', 2, 16))));
    return z;
  };
  const radius = (n) => Math.min(MAX_R, tip * Math.sqrt(n.k) + n.run * TAPER);

  for (let l = count - 2; l >= 0; l--) {
    await pause(count - l, 'supports');
    forbidden.clear();
    ownPolys = boxed(cuts[l]);

    // 1. the branches from the layer above step down to this one
    const grid = new Map(), reach = Math.min(REACH, Math.max(2 * step * l, 2 * tip));
    for (const n of nodes) { const c = Math.floor(n.x / reach) + ',' + Math.floor(n.y / reach); let g = grid.get(c); if (!g) grid.set(c, g = []); g.push(n); }
    const aim = nodes.map((n) => {
      let best = null, bd = reach * reach;
      const i = Math.floor(n.x / reach), j = Math.floor(n.y / reach);
      for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const m of grid.get(u + ',' + v) || []) {
        if (m === n) continue;
        const d = (m.x - n.x) ** 2 + (m.y - n.y) ** 2;
        if (d < bd) { bd = d; best = m; }
      }
      return best ? [best.x, best.y, Math.sqrt(bd)] : null;
    });
    const moved = [];
    nodes.forEach((n, i) => {
      let x = n.x, y = n.y;
      const a = aim[i];
      if (a && a[2] > 1e-6) { const s = Math.min(step, a[2] / 2) / a[2]; x += (a[0] - x) * s; y += (a[1] - y) * s; }
      const z = zone(l, radius(n));
      if (inside(z, x, y)) {
        // out by the shortest way, as far as one layer's step allows
        const [ex, ey] = exit(z, x, y), d = Math.hypot(ex - n.x, ey - n.y);
        if (d <= step) { x = ex; y = ey; } else { x = n.x + (ex - n.x) / d * step; y = n.y + (ey - n.y) / d * step; }
      }
      if (inside(ownPolys, x, y)) return;   // no way round: it stands on the part
      n.run += Math.hypot(x - n.x, y - n.y, H); n.x = x; n.y = y;
      moved.push(n);
    });

    // 2. branches that meet become one
    moved.sort((p, q) => q.k - p.k);
    const joined = new Map(), big = MAX_R;
    nodes = [];
    for (const n of moved) {
      const i = Math.floor(n.x / big), j = Math.floor(n.y / big);
      let into = null;
      for (let u = i - 1; u <= i + 1 && !into; u++) for (let v = j - 1; v <= j + 1 && !into; v++) for (const m of joined.get(u + ',' + v) || []) {
        if (Math.hypot(m.x - n.x, m.y - n.y) <= Math.min(radius(m), big)) { into = m; break; }
      }
      if (into) { into.run = (into.run * into.k + n.run * n.k) / (into.k + n.k); into.k += n.k; continue; }
      nodes.push(n);
      let g = joined.get(i + ',' + j); if (!g) joined.set(i + ',' + j, g = []); g.push(n);
    }

    // 3. new contact points under what hangs two layers up (on the first layer, one up as well)
    for (const from of l === 0 ? [1, 0] : [l + 1]) {
      const f = from < count ? fresh[from] : null;
      if (!f) continue;
      const polys = boxed(f), cand = [], holds = [];
      for (const { pts } of polys) {
        let carry = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          for (; carry <= len; carry += spacing) cand.push([p[0] + (q[0] - p[0]) * (len ? carry / len : 0), p[1] + (q[1] - p[1]) * (len ? carry / len : 0)]);
          carry -= len;
        }
      }
      const B = f.bounds();
      for (let y = B.min[1] + spacing / 2; y < B.max[1]; y += spacing) for (let x = B.min[0] + spacing / 2; x < B.max[0]; x += spacing) if (inside(polys, x, y)) cand.push([x, y]);
      for (let [x, y] of cand) {
        const z = zone(l, tip * 0.5);
        // a point against a wall is set just clear of it; one that cannot be is under the part's own material
        if (inside(z, x, y)) { [x, y] = exit(z, x, y); if (inside(ownPolys, x, y)) continue; }
        holds.push(circle(x, y, spacing, 12));
        if (taken(x, y, l)) continue;
        const k = key(x, y); let g = cells.get(k); if (!g) cells.set(k, g = []); g.push({ x, y, l });
        nodes.push({ x, y, k: 1, run: 0 });
      }
      if (holds.length) held[from] = keep(new CS(holds));
    }

    // 4. this layer's branches, clear of the part and never right against something above
    if (!nodes.length) continue;
    const discs = nodes.map((n) => { const r = radius(n) + (l === 0 ? 1.2 : 0); return circle(n.x, n.y, r, r < 1.5 ? 12 : 24); });
    const all = keep(new CS(discs));
    const s = keep(keep(keep(all.intersect(bed)).subtract(keep(cuts[l].offset(gap, 'Miter')))).subtract(cuts[l + 1]));
    region[l] = s.isEmpty() ? null : s;
  }
  return { region, held };
}
