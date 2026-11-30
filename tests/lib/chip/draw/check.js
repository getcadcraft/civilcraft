/* SPDX-License-Identifier: Apache-2.0 */
/**
 * check.js — CadCraft's own width, spacing and enclosure checks for the Draw tab (0.12 EC.15). DOM-free.
 * They run on the cell being drawn, after every change, against the rules of a technology file (tech.js). An aid while drawing:
 * NOT a sign-off rule check. A foundry's own rule deck in its own checker is still what decides.
 *
 * Method (ours; no checker's code was read). Every shape with edges along the axes is cut into rectangles (edit.js flatten). The
 * corner coordinates of all rectangles make one grid; each grid cell knows which layers cover it (one bit per layer). On that grid:
 *   width      a run of covered cells along a row or a column, with uncovered cells at both ends, is the distance between two facing
 *              edges of the merged layer; a run shorter than the rule is a place that is too narrow
 *   space      a run of uncovered cells between covered ones is the gap between two facing edges (of one shape, a notch, or of two);
 *              also corner to corner: two outside corners that face each other diagonally, measured straight (Euclidean)
 *   space to another layer   the same runs between the two selections (only where they do not touch or overlap)
 *   enclosure  from every outside edge of the inner selection, the cells outward up to the rule must be covered by the outer layers;
 *              "on one of two adjacent sides" is met when two opposite sides have it (rectangular inner shapes only)
 *   extension  where two layers cross (a gate), the first must run on past the second by the rule
 *   exact      each merged shape is a square of the rule's size;   area: each merged shape is at least the rule's area
 * Limits, said in the panel too: shapes with an edge at an angle are not checked (counted); corner-to-corner spacing between two
 * different layers is not checked; a cell that makes a grid of more than `maxCells` cells is not checked live.
 *
 *   checkLayout(flat, tech, { maxCells }) → { violations: [{ rule, kind, layer, text, box, found, min, unit }], notes: [code], stats }
 *   found / min are in um (um² for area); box is in database units.
 */
const SQ = (v) => v * v;

function gridOf(lists) {
  const xs = new Set(), ys = new Set();
  for (const rs of lists) for (const r of rs) { xs.add(r[0]); xs.add(r[2]); ys.add(r[1]); ys.add(r[3]); }
  const X = Float64Array.from(xs).sort(), Y = Float64Array.from(ys).sort();
  return { X, Y, nx: Math.max(0, X.length - 1), ny: Math.max(0, Y.length - 1) };
}
function lower(a, v) { let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }

/** Join markers of one rule that touch, so one narrow wire is one row in the list. */
function joinMarkers(list) {
  const out = [];
  for (const m of list) {
    let cur = m;
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < out.length; i++) { const o = out[i]; if (o.rule === cur.rule && o.layer === cur.layer && o.box[0] <= cur.box[2] && cur.box[0] <= o.box[2] && o.box[1] <= cur.box[3] && cur.box[1] <= o.box[3]) { cur = { ...cur, box: [Math.min(o.box[0], cur.box[0]), Math.min(o.box[1], cur.box[1]), Math.max(o.box[2], cur.box[2]), Math.max(o.box[3], cur.box[3])], found: Math.min(o.found, cur.found) }; out.splice(i, 1); again = true; break; } }
    }
    out.push(cur);
  }
  return out;
}

export function checkLayout(flat, tech, { maxCells = 6e6, maxPerRule = 400 } = {}) {
  const t0 = Date.now(), notes = [], violations = [];
  if (flat.angled) notes.push('angled');
  if (flat.cut) notes.push('cut');
  const names = tech.layers.map((l) => l.name), bit = new Map(names.map((n, i) => [n, i < 31 ? (1 << i) >>> 0 : 0]));
  if (names.length > 31) notes.push('layers');
  const lists = tech.layers.map((l) => flat.rects.get(l.gds[0] + '/' + l.gds[1]) || []);
  const has = new Map(names.map((n, i) => [n, lists[i].length > 0]));
  const { X, Y, nx, ny } = gridOf(lists);
  const stats = { rects: lists.reduce((s, a) => s + a.length, 0), cells: nx * ny, rules: 0, ms: 0 };
  if (!nx || !ny) { stats.ms = Date.now() - t0; return { violations, notes, stats }; }
  if (nx * ny > maxCells) { notes.push('toobig'); stats.ms = Date.now() - t0; return { violations, notes, stats }; }
  const G = new Uint32Array(nx * ny);
  lists.forEach((rs, li) => { const b = bit.get(names[li]); if (!b) return; for (const r of rs) { const i0 = lower(X, r[0]), i1 = lower(X, r[2]), j0 = lower(Y, r[1]), j1 = lower(Y, r[3]); for (let j = j0; j < j1; j++) { const o = j * nx; for (let i = i0; i < i1; i++) G[o + i] |= b; } } });
  const um = (db) => db / tech.dbPerUm;
  const maskOf = (s) => { let needBits = bit.get(s.layer) || 0, forbid = 0; for (const n of s.and || []) needBits |= bit.get(n) || 0; for (const n of s.not || []) forbid |= bit.get(n) || 0; return { need: needBits, forbid }; };
  const anyOf = (ns) => ns.reduce((m, n) => m | (bit.get(n) || 0), 0);
  const selName = (s) => s.layer + (s.and ? ' on ' + s.and.join(' and ') : '') + (s.not ? ' off ' + s.not.join(', ') : '');

  /** Connected pieces of a selection: [{ box (cell indexes), cells, area }] with comp[] holding each cell's piece number + 1. */
  const pieces = (m) => {
    const comp = new Int32Array(nx * ny), out = [], stack = [];
    for (let s = 0; s < G.length; s++) {
      const v = G[s]; if (comp[s] || (v & m.need) !== m.need || (v & m.forbid)) continue;
      const id = out.length + 1, p = { i0: nx, j0: ny, i1: -1, j1: -1, area: 0 };
      comp[s] = id; stack.push(s);
      while (stack.length) {
        const c = stack.pop(), i = c % nx, j = (c - i) / nx;
        p.area += (X[i + 1] - X[i]) * (Y[j + 1] - Y[j]);
        if (i < p.i0) p.i0 = i; if (i > p.i1) p.i1 = i; if (j < p.j0) p.j0 = j; if (j > p.j1) p.j1 = j;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const q = b * nx + a, w = G[q]; if (!comp[q] && (w & m.need) === m.need && !(w & m.forbid)) { comp[q] = id; stack.push(q); } }
      }
      out.push(p);
    }
    return { comp, list: out };
  };
  const boxOf = (p) => [X[p.i0], Y[p.j0], X[p.i1 + 1], Y[p.j1 + 1]];

  for (const r of tech.rules) {
    if (r.kind === 'value') continue;
    const primary = r.kind === 'extension' ? r.of : r.layer;
    if (!has.get(primary) || !bit.get(primary)) continue;
    stats.rules++;
    const min = tech.db(r.min), found = [];
    const mark = (box, f, unit = 'um') => { if (found.length < maxPerRule) found.push({ rule: r.id, kind: r.kind, layer: primary, text: r.text, box, found: f, min: r.min, unit }); };

    if (r.kind === 'width' || r.kind === 'space') {
      const A = maskOf(r), okA = (v) => (v & A.need) === A.need && !(v & A.forbid);
      const B = r.kind === 'space' && r.to ? maskOf(r.to) : null, okB = B ? (v) => (v & B.need) === B.need && !(v & B.forbid) : null;
      if (B && !has.get(r.to.layer)) continue;
      // rows, then columns: the same scan with the axes swapped
      for (let pass = 0; pass < 2; pass++) {
        const n1 = pass ? ny : nx, n2 = pass ? nx : ny, P = pass ? Y : X, Q = pass ? X : Y;
        for (let j = 0; j < n2; j++) {
          let runStart = -1, lastEnd = -1, lastKind = 0;   // lastKind: 1 = A, 2 = B (for two layers)
          for (let i = 0; i <= n1; i++) {
            const v = i < n1 ? (pass ? G[i * nx + j] : G[j * nx + i]) : 0;
            const a = i < n1 && okA(v), b = !!B && i < n1 && okB(v);
            if (r.kind === 'width') {
              if (a && runStart < 0) runStart = i;
              if (!a && runStart >= 0) { const len = P[i] - P[runStart]; if (len < min) mark(pass ? [Q[j], P[runStart], Q[j + 1], P[i]] : [P[runStart], Q[j], P[i], Q[j + 1]], um(len)); runStart = -1; }
            } else if (!B) {
              if (a) { if (lastEnd >= 0 && lastEnd < i) { const len = P[i] - P[lastEnd]; if (len < min) mark(pass ? [Q[j], P[lastEnd], Q[j + 1], P[i]] : [P[lastEnd], Q[j], P[i], Q[j + 1]], um(len)); } lastEnd = i + 1; }
            } else {
              const kind = a && b ? 3 : a ? 1 : b ? 2 : 0;
              if (kind) { if (lastEnd >= 0 && lastEnd < i && lastKind !== 3 && kind !== 3 && lastKind !== kind) { const len = P[i] - P[lastEnd]; if (len < min) mark(pass ? [Q[j], P[lastEnd], Q[j + 1], P[i]] : [P[lastEnd], Q[j], P[i], Q[j + 1]], um(len)); } lastEnd = i + 1; lastKind = kind; }
            }
          }
        }
      }
      if (r.kind === 'space' && !B) {
        // corner to corner: an outside corner is a grid point with exactly one of its four cells covered
        const ne = [], sw = [], nw = [], se = [];
        const at = (i, j) => (i >= 0 && j >= 0 && i < nx && j < ny && okA(G[j * nx + i]) ? 1 : 0);
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
          const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), d = at(i, j);
          if (a + b + c + d !== 1) continue;
          (a ? ne : d ? sw : b ? nw : se).push([X[i], Y[j]]);
        }
        const pair = (from, to, sy) => { to.sort((p, q) => p[0] - q[0]); const tx = Float64Array.from(to, (q) => q[0]); if (!tx.length) return; for (const p of from) { let k = lower(tx, p[0]); for (; k < to.length && to[k][0] - p[0] < min; k++) { const dx = to[k][0] - p[0], dy = (to[k][1] - p[1]) * sy; if (dx > 0 && dy > 0 && SQ(dx) + SQ(dy) < SQ(min)) mark([p[0], Math.min(p[1], to[k][1]), to[k][0], Math.max(p[1], to[k][1])], um(Math.hypot(dx, dy))); } } };
        if (ne.length * sw.length < 4e6) pair(ne, sw, 1); else notes.push('corners');
        if (se.length * nw.length < 4e6) pair(se, nw, -1);
      }
    } else if (r.kind === 'enclosure') {
      const A = maskOf(r), okA = (v) => (v & A.need) === A.need && !(v & A.forbid), outer = anyOf(r.by);
      /** How far the outer layers reach from side `s` (0 left, 1 bottom, 2 right, 3 top) of cell (i, j), up to `min`. */
      const reach = (i, j, s) => {
        let d = 0;
        if (s === 0) { for (let k = i - 1; d < min; k--) { if (k < 0 || !(G[j * nx + k] & outer)) return d; d += X[k + 1] - X[k]; } }
        else if (s === 2) { for (let k = i + 1; d < min; k++) { if (k >= nx || !(G[j * nx + k] & outer)) return d; d += X[k + 1] - X[k]; } }
        else if (s === 1) { for (let k = j - 1; d < min; k--) { if (k < 0 || !(G[k * nx + i] & outer)) return d; d += Y[k + 1] - Y[k]; } }
        else { for (let k = j + 1; d < min; k++) { if (k >= ny || !(G[k * nx + i] & outer)) return d; d += Y[k + 1] - Y[k]; } }
        return Math.min(d, min);
      };
      const edge = (i, j, s) => { const a = s === 0 ? i - 1 : s === 2 ? i + 1 : i, b = s === 1 ? j - 1 : s === 3 ? j + 1 : j; return a < 0 || b < 0 || a >= nx || b >= ny || !okA(G[b * nx + a]); };
      if (!r.adjacent) {
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const v = G[j * nx + i]; if (!okA(v)) continue;
          if (!(v & outer)) { mark([X[i], Y[j], X[i + 1], Y[j + 1]], 0); continue; }
          if (!min) continue;
          for (let s = 0; s < 4; s++) if (edge(i, j, s)) { const d = reach(i, j, s); if (d < min) mark(s === 0 ? [X[i] - min, Y[j], X[i], Y[j + 1]] : s === 2 ? [X[i + 1], Y[j], X[i + 1] + min, Y[j + 1]] : s === 1 ? [X[i], Y[j] - min, X[i + 1], Y[j]] : [X[i], Y[j + 1], X[i + 1], Y[j + 1] + min], um(d)); }
        }
      } else {
        const { list } = pieces(A);
        for (const p of list) {
          const b = boxOf(p);
          if (Math.abs(p.area - (b[2] - b[0]) * (b[3] - b[1])) > 0.5) { if (!notes.includes('adjacent-shape')) notes.push('adjacent-shape'); continue; }
          const side = [min, min, min, min];
          for (let j = p.j0; j <= p.j1; j++) { side[0] = Math.min(side[0], reach(p.i0, j, 0)); side[2] = Math.min(side[2], reach(p.i1, j, 2)); }
          for (let i = p.i0; i <= p.i1; i++) { side[1] = Math.min(side[1], reach(i, p.j0, 1)); side[3] = Math.min(side[3], reach(i, p.j1, 3)); }
          const best = Math.max(Math.min(side[0], side[2]), Math.min(side[1], side[3]));
          if (best < min) mark([b[0] - min, b[1] - min, b[2] + min, b[3] + min], um(best));
        }
      }
    } else if (r.kind === 'extension') {
      const of = bit.get(r.of), beyond = bit.get(r.beyond);
      if (!has.get(r.beyond) || !beyond) continue;
      const both = of | beyond;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if ((G[j * nx + i] & both) !== both) continue;
        for (let s = 0; s < 4; s++) {
          const di = s === 0 ? -1 : s === 2 ? 1 : 0, dj = s === 1 ? -1 : s === 3 ? 1 : 0;
          let a = i + di, b = j + dj;
          if (a >= 0 && b >= 0 && a < nx && b < ny && (G[b * nx + a] & beyond)) continue;   // the second layer goes on: not an end
          let d = 0;
          for (; d < min; a += di, b += dj) { if (a < 0 || b < 0 || a >= nx || b >= ny || !(G[b * nx + a] & of)) break; d += di ? X[a + 1] - X[a] : Y[b + 1] - Y[b]; }
          if (d < min) mark(s === 0 ? [X[i] - min, Y[j], X[i], Y[j + 1]] : s === 2 ? [X[i + 1], Y[j], X[i + 1] + min, Y[j + 1]] : s === 1 ? [X[i], Y[j] - min, X[i + 1], Y[j]] : [X[i], Y[j + 1], X[i + 1], Y[j + 1] + min], um(d));
        }
      }
    } else if (r.kind === 'exact' || r.kind === 'area') {
      const { list } = pieces(maskOf(r));
      for (const p of list) {
        const b = boxOf(p), w = b[2] - b[0], h = b[3] - b[1];
        if (r.kind === 'area') { const a = p.area / SQ(tech.dbPerUm); if (a < r.min - 1e-9) mark(b, +a.toPrecision(6), 'um2'); }
        else if (w !== min || h !== min || Math.abs(p.area - w * h) > 0.5) mark(b, um(Math.abs(w - min) >= Math.abs(h - min) ? w : h));
      }
    }
    for (const m of joinMarkers(found)) violations.push({ ...m, on: r.kind === 'extension' ? r.of + ' past ' + r.beyond : selName(r) });
  }
  stats.ms = Date.now() - t0;
  return { violations, notes, stats };
}

/** One line per violation, in plain words (the panel has its own translated wording; this is for tests and logs). */
export function violationText(v) { return v.rule + ' ' + v.text + ': ' + v.found + ' ' + (v.unit === 'um2' ? 'um²' : 'um') + ', needs ' + v.min; }
