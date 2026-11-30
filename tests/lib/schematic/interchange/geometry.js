/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geometry.js — connectivity from drawn geometry (0.12 CL.7). DOM-free, no imports.
 * A schematic file joins things by where they sit: a wire joins its two ends; a point (a pin, a flag, a label, a wire end, a junction) that lies on a wire joins
 * that wire; two points at the same place are one. Wires that merely cross do not join.
 *
 * resolve({ points:[{x,y,tag}], segments:[[x1,y1,x2,y2]] }) → { rootOf(x,y) → string, same(x1,y1,x2,y2) }
 *   `points` are the places that may touch a wire's middle. A point on the middle of a segment joins it. Segments are axis-aligned or diagonal.
 */
const key = (x, y) => x + ',' + y;

export function resolve({ points = [], segments = [] }) {
  const parent = new Map();
  const find = (a) => { if (!parent.has(a)) parent.set(a, a); let r = a; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(a) !== r) { const n = parent.get(a); parent.set(a, r); a = n; } return r; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb < ra ? ra : rb, rb < ra ? rb : ra); };
  const byX = new Map(), byY = new Map(), all = new Map();
  const addPoint = (x, y) => { const k = key(x, y); if (all.has(k)) return; all.set(k, [x, y]); find(k); (byX.get(x) || byX.set(x, []).get(x)).push([x, y]); (byY.get(y) || byY.set(y, []).get(y)).push([x, y]); };
  for (const p of points) addPoint(p.x, p.y);
  for (const [x1, y1, x2, y2] of segments) { addPoint(x1, y1); addPoint(x2, y2); union(key(x1, y1), key(x2, y2)); }
  // points on the same vertical or horizontal line, sorted once, so a segment finds the points inside it by bisection
  const sorted = (m, i) => { for (const l of m.values()) l.sort((p, q) => p[i] - q[i]); };
  sorted(byX, 1); sorted(byY, 0);
  const inside = (list, i, lo, hi) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m][i] <= lo) a = m + 1; else b = m; } const out = []; for (let k = a; k < list.length && list[k][i] < hi; k++) out.push(list[k]); return out; };
  let diag = null;
  for (const [x1, y1, x2, y2] of segments) {
    const a = key(x1, y1);
    let cand = [];
    if (x1 === x2) cand = inside(byX.get(x1) || [], 1, Math.min(y1, y2), Math.max(y1, y2));
    else if (y1 === y2) cand = inside(byY.get(y1) || [], 0, Math.min(x1, x2), Math.max(x1, x2));
    else { diag = diag || [...all.values()]; const dx = x2 - x1, dy = y2 - y1; cand = diag.filter(([x, y]) => (x - x1) * dy === (y - y1) * dx && x > Math.min(x1, x2) && x < Math.max(x1, x2)); }
    for (const [x, y] of cand) union(a, key(x, y));
  }
  return { rootOf: (x, y) => find(key(x, y)), same: (a, b, c, d) => find(key(a, b)) === find(key(c, d)), has: (x, y) => all.has(key(x, y)) };
}

/** A turn of a local offset: quarter turns in the sheet's own handedness (x right, y down): 1 turn maps (x, y) to (-y, x). */
export function turn(x, y, q) { switch (((q % 4) + 4) % 4) { case 1: return [-y, x]; case 2: return [-x, -y]; case 3: return [y, -x]; default: return [x, y]; } }

/**
 * The quarter turn (0-3) of our part that best matches pins found in a file. ours: {id:[x,y]} (local, our units); theirs: {id:[x,y]} (sheet positions, our units).
 * Both are compared about their centres. Returns { rot, err }.
 */
export function bestTurn(ours, theirs) {
  const ids = Object.keys(ours).filter((i) => theirs[i]);
  if (!ids.length) return { rot: 0, err: 0 };
  const cen = (o) => [ids.reduce((s, i) => s + o[i][0], 0) / ids.length, ids.reduce((s, i) => s + o[i][1], 0) / ids.length];
  const [ox, oy] = cen(ours), [tx, ty] = cen(theirs);
  let best = { rot: 0, err: Infinity };
  for (let q = 0; q < 4; q++) {
    let err = 0;
    for (const i of ids) { const [rx, ry] = turn(ours[i][0] - ox, ours[i][1] - oy, q); err += Math.hypot(rx - (theirs[i][0] - tx), ry - (theirs[i][1] - ty)); }
    if (err < best.err - 1e-9) best = { rot: q, err };
  }
  return best;
}

/** Offsets 0, then rings of growing size around it, as multiples of one grid step: where to try a part that would sit on another net's pin. */
export function spiral(maxR = 6) {
  const out = [[0, 0]];
  for (let r = 1; r <= maxR; r++) for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) if (Math.max(Math.abs(x), Math.abs(y)) === r) out.push([x, y]);
  return out;
}

/**
 * Wires for nets, drawn so that they join what the nets say and nothing else. nets: [{ pts: [[x, y], ...], ground }] (ground nets are not wired: the caller marks each
 * of their pins). Returns { segs: [[x1, y1, x2, y2], ...] per net (null for a net that could not be drawn clear of the others), flagged: Set of net indexes }.
 * Pins of different nets must not share a point (the caller moves parts first). A net is drawn as a tree through its pins (nearest first), every branch one straight
 * line or an L (horizontal first, else vertical first); a branch that would touch another net's pin or wire in either way makes the net "flagged".
 */
export function routeNets(nets) {
  const px = new Map(), py = new Map();
  nets.forEach((n, i) => { for (const [x, y] of n.pts) { (px.get(x) || px.set(x, []).get(x)).push([y, i]); (py.get(y) || py.set(y, []).get(y)).push([x, i]); } });
  const placed = [], out = nets.map(() => null), flagged = new Set();
  const touch = (s, net) => {   // does a straight segment s touch a pin or a placed wire of another net?
    const [x1, y1, x2, y2] = s, lox = Math.min(x1, x2), hix = Math.max(x1, x2), loy = Math.min(y1, y2), hiy = Math.max(y1, y2);
    if (x1 === x2) { for (const [y, i] of px.get(x1) || []) if (i !== net && y >= loy && y <= hiy) return true; }
    else for (const [x, i] of py.get(y1) || []) if (i !== net && x >= lox && x <= hix) return true;
    const on = (x, y, t) => x >= Math.min(t[0], t[2]) && x <= Math.max(t[0], t[2]) && y >= Math.min(t[1], t[3]) && y <= Math.max(t[1], t[3]) && (t[0] === t[2] ? x === t[0] : y === t[1]);
    for (const p of placed) {
      if (p.net === net) continue;
      const t = p.s;
      if (Math.max(t[0], t[2]) < lox || Math.min(t[0], t[2]) > hix || Math.max(t[1], t[3]) < loy || Math.min(t[1], t[3]) > hiy) continue;
      if (on(x1, y1, t) || on(x2, y2, t) || on(t[0], t[1], s) || on(t[2], t[3], s)) return true;
    }
    return false;
  };
  const order = nets.map((n, i) => i).sort((a, b) => nets[a].pts.length - nets[b].pts.length || a - b);
  for (const i of order) {
    const n = nets[i]; if (n.ground) continue;
    const pts = [...new Map(n.pts.map((p) => [p[0] + ',' + p[1], p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (pts.length < 2) { out[i] = []; continue; }
    // a tree by nearest-first growth
    const inTree = [pts[0]], rest = pts.slice(1), mine = [];
    let okNet = true;
    while (rest.length && okNet) {
      let best = null;
      for (const r of rest) for (const t of inTree) { const d = Math.abs(r[0] - t[0]) + Math.abs(r[1] - t[1]); if (!best || d < best.d) best = { d, r, t }; }
      const { r, t } = best, [ax, ay] = t, [bx, by] = r;
      let cand;
      if (ax === bx || ay === by) cand = [[[ax, ay, bx, by]]]; else cand = [[[ax, ay, bx, ay], [bx, ay, bx, by]], [[ax, ay, ax, by], [ax, by, bx, by]]];
      const pick = cand.find((path) => path.every((s) => !touch(s, i) && !mine.some((m) => false)));
      if (!pick) { okNet = false; break; }
      for (const s of pick) { mine.push(s); placed.push({ net: i, s }); }
      inTree.push(r); rest.splice(rest.indexOf(r), 1);
    }
    if (!okNet) { for (let k = placed.length - 1; k >= 0; k--) if (placed[k].net === i) placed.splice(k, 1); flagged.add(i); } else out[i] = mine;
  }
  return { segs: out, flagged };
}
