/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wifi.js — Wi-Fi coverage of one level (0.14 MW.431): the walls and openings of a level turned into the walls of indoor.js, a loss per wall class and band,
 * a signal map (strongest access point per cell), a room table and the shared-channel note. DOM-free; no words (errors are codes the app words).
 * Method: the ray tracing of indoor.js (direct ray and, if asked, reflected rays), each wall crossed costs its class loss at the band, an opening costs the loss of
 * the door or window that fills it instead of the wall's. 2-D, one level: floors, furniture and people are not in it. Every loss is a starting value the person changes.
 * Units: the level reader gives millimetres, everything here is metres, hertz, dBm.
 */
import { received } from './indoor.js';

export const BANDS = { '2.4': 2.437e9, '5': 5.5e9, '6': 6.5e9 };
export const CLASSES = ['light', 'brick', 'concrete', 'glass', 'metal', 'doorWood', 'doorMetal', 'windowPlain', 'windowCoated'];
/** STARTING values in dB per wall class at 2.4, 5 and 6 GHz: round figures in the range indoor-propagation texts quote, not measurements of any building. */
export const DEFAULT_LOSSES = {
  light: { '2.4': 3, '5': 4, '6': 5 }, brick: { '2.4': 8, '5': 11, '6': 12 }, concrete: { '2.4': 12, '5': 18, '6': 20 }, glass: { '2.4': 3, '5': 4, '6': 5 },
  metal: { '2.4': 20, '5': 26, '6': 28 }, doorWood: { '2.4': 3, '5': 4, '6': 5 }, doorMetal: { '2.4': 14, '5': 18, '6': 20 }, windowPlain: { '2.4': 2, '5': 3, '6': 4 }, windowCoated: { '2.4': 9, '5': 14, '6': 16 },
};
export const DEFAULT_LIMITS = { good: -65, usable: -75, none: -85 };   // dBm
const MAT_CLASS = [[/concrete|cmu|precast|reinforced/i, 'concrete'], [/brick|block|stone|masonry|render/i, 'brick'], [/glass|glaz/i, 'glass'], [/metal|steel|alumin|zinc|copper/i, 'metal'], [/gypsum|plaster|stud|wood|timber|osb|plywood|insulation|drywall|air|generic/i, 'light']];
/** Class of one material word (a layer's `mat`): 'light' for a word it does not know. */
export const classOfMat = (mat) => { const s = String(mat || ''); for (const [re, c] of MAT_CLASS) if (re.test(s)) return c; return 'light'; };
/** The class a wall type picks from its core layer: wall = { typeKey, mats: [mat…], coreMat }; overrides = { typeKey: class } is the person's change per type. */
export function wallClass(wall, overrides = {}) {
  const o = overrides && overrides[wall.typeKey];
  if (CLASSES.includes(o)) return o;
  return classOfMat(wall.coreMat || (wall.mats && wall.mats[0]));
}
/** Class of a door or window: a name or type that says metal / steel is a metal door, coated / low-e / tinted a coated window. */
export function openingClass(op) {
  const s = [op.typeKey, op.typeName, op.name, op.family].filter(Boolean).join(' ');
  if (op.kind === 'door') return /metal|steel|alumin|fire/i.test(s) ? 'doorMetal' : 'doorWood';
  return /coat|low-?e|tint|solar|reflect/i.test(s) ? 'windowCoated' : 'windowPlain';
}
/** Loss in dB of a class at a band, from the person's table (falls back to the starting values). */
export const lossOf = (cls, band, losses = DEFAULT_LOSSES) => { const v = (losses[cls] || DEFAULT_LOSSES[cls] || {})[band]; return Number.isFinite(v) ? v : 0; };

/**
 * levelWalls(plan, { band, losses, overrides }) → walls for indoor.js in metres: { a, b, lossDb, reflectDb, name, cls, opening }.
 * plan = { walls: [{ guid, segs: [[[x,y],[x,y]]…] (chords, mm), typeKey, mats, coreMat }], openings: [{ kind, wall (guid), a: [x,y], b: [x,y] (mm, on the wall's centre line), … }] }.
 * A wall chord is cut where an opening on that wall lies along it; the cut piece takes the opening's class loss.
 */
export function levelWalls(plan, { band = '5', losses = DEFAULT_LOSSES, overrides = {} } = {}) {
  const out = [], ops = new Map();
  for (const o of plan.openings || []) { if (!ops.has(o.wall)) ops.set(o.wall, []); ops.get(o.wall).push(o); }
  for (const w of plan.walls || []) {
    const cls = wallClass(w, overrides);
    for (const [p, q] of w.segs) {
      const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy;
      if (L2 < 1) continue;
      const cuts = [];
      for (const o of ops.get(w.guid) || []) {
        const t0 = ((o.a[0] - p[0]) * dx + (o.a[1] - p[1]) * dy) / L2, t1 = ((o.b[0] - p[0]) * dx + (o.b[1] - p[1]) * dy) / L2;
        const a = Math.max(0, Math.min(t0, t1)), b = Math.min(1, Math.max(t0, t1));
        if (b - a > 1e-6) cuts.push({ a, b, cls: openingClass(o) });
      }
      cuts.sort((x, y) => x.a - y.a);
      const pt = (t) => [(p[0] + dx * t) / 1000, (p[1] + dy * t) / 1000], push = (a, b, c, opening) => { if (b - a > 1e-6) out.push({ a: pt(a), b: pt(b), lossDb: lossOf(c, band, losses), reflectDb: 6, name: w.guid, cls: c, opening }); };
      let at = 0;
      for (const c of cuts) { if (c.a < at) continue; push(at, c.a, cls, false); push(c.a, c.b, c.cls, true); at = c.b; }
      push(at, 1, cls, false);
    }
  }
  return out;
}

/** Bounds [x0, y0, x1, y1] (metres) of the walls, widened by `pad`. */
export function boundsOf(walls, pad = 0.5) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const w of walls) for (const p of [w.a, w.b]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return Number.isFinite(x0) ? [x0 - pad, y0 - pad, x1 + pad, y1 + pad] : null;
}

/**
 * mapRows(aps, walls, { bounds, cell (m), band, maxOrder, from, to, shared }) → { nx, ny, x0, y0, cell, rows: [{ j, dbm: Float32Array, server: Int16Array }] } for grid rows from..to-1.
 * aps = [{ x, y (m), ptDbm, gainDb, channel }]. Cell centres are the receivers. The grid is the same for every call with the same bounds and cell, so a worker can take a slice.
 */
export function gridOf(bounds, cell) {
  const c = Math.max(0.05, Number(cell) || 0.25), nx = Math.max(1, Math.ceil((bounds[2] - bounds[0]) / c - 1e-9)), ny = Math.max(1, Math.ceil((bounds[3] - bounds[1]) / c - 1e-9));
  if (nx * ny > 400000) throw new Error('tooManyCells');
  return { nx, ny, x0: bounds[0], y0: bounds[1], cell: c };
}
export function mapRows(aps, walls, { bounds, cell = 0.25, band = '5', maxOrder = 1, from = 0, to = null, grDb = 0 } = {}) {
  const g = gridOf(bounds, cell), f = BANDS[band] || BANDS['5'], rows = [], end = to === null ? g.ny : Math.min(to, g.ny);
  for (let j = from; j < end; j++) {
    const dbm = new Float32Array(g.nx), server = new Int16Array(g.nx);
    for (let i = 0; i < g.nx; i++) {
      const rx = [g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell];
      let best = -Infinity, bi = -1;
      aps.forEach((ap, k) => { const r = received([ap.x, ap.y], rx, walls, { ptDbm: ap.ptDbm ?? 20, gtDb: ap.gainDb ?? 0, grDb, f, maxOrder }); if (r.prDbm > best) { best = r.prDbm; bi = k; } });
      dbm[i] = best; server[i] = bi;
    }
    rows.push({ j, dbm, server });
  }
  return { ...g, rows };
}
/** The whole map in one go, in slices so a caller can show progress and stop: onProgress(fraction), cancelled() → true stops (returns null). Awaits a tick between slices. */
export async function computeMap(aps, walls, o, { onProgress = null, cancelled = null, slice = 4 } = {}) {
  const g = gridOf(o.bounds, o.cell), rows = [];
  for (let j = 0; j < g.ny; j += slice) {
    if (cancelled && cancelled()) return null;
    rows.push(...mapRows(aps, walls, { ...o, from: j, to: j + slice }).rows);
    if (onProgress) onProgress(Math.min(1, (j + slice) / g.ny));
    await new Promise((r) => setTimeout(r, 0));
  }
  return { ...g, rows };
}
/** Colour of a level in dBm against the three limits: above good green, above usable yellow-green, above none orange, below none red. */
export function colorOf(dbm, limits = DEFAULT_LIMITS) { return dbm >= limits.good ? '#2e9e44' : dbm >= limits.usable ? '#b5c935' : dbm >= limits.none ? '#e8a23a' : '#c8453a'; }
/** The legend entries in order: [{ color, from (dBm or null), key }] — the words belong to the app. */
export const legend = (limits = DEFAULT_LIMITS) => [{ key: 'good', color: colorOf(limits.good, limits), from: limits.good }, { key: 'usable', color: colorOf(limits.usable, limits), from: limits.usable }, { key: 'weak', color: colorOf(limits.none, limits), from: limits.none }, { key: 'none', color: colorOf(-999, limits), from: null }];
const inPoly = (poly, p) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/**
 * roomTable(map, rooms, aps) → [{ name, cells, weakest, mean (dBm, mean of the cells' dBm), server (index of the access point serving most cells, -1 none), above: { good, usable } fractions }]
 * rooms = [{ name, poly: [[x,y]…] (metres) }]; limits for the fractions come from `limits`.
 */
export function roomTable(map, rooms, limits = DEFAULT_LIMITS) {
  return rooms.map((r) => {
    let n = 0, sum = 0, weakest = Infinity, good = 0, usable = 0; const votes = new Map();
    for (const row of map.rows) {
      const y = map.y0 + (row.j + 0.5) * map.cell;
      for (let i = 0; i < map.nx; i++) {
        const x = map.x0 + (i + 0.5) * map.cell;
        if (!inPoly(r.poly, [x, y])) continue;
        const v = row.dbm[i]; n++; sum += v; if (v < weakest) weakest = v; if (v >= limits.good) good++; if (v >= limits.usable) usable++;
        votes.set(row.server[i], (votes.get(row.server[i]) || 0) + 1);
      }
    }
    let server = -1, best = 0; for (const [k, c] of votes) if (c > best) { best = c; server = k; }
    return { name: r.name, cells: n, weakest: n ? weakest : null, mean: n ? sum / n : null, server, good: n ? good / n : 0, usable: n ? usable / n : 0 };
  });
}
/** Pairs of access points on the same channel (same band) that hear each other above the "none" limit: [{ a, b, dbm }] (indices). */
export function sharedChannels(aps, walls, { band = '5', limits = DEFAULT_LIMITS, maxOrder = 1 } = {}) {
  const out = [], f = BANDS[band] || BANDS['5'];
  for (let i = 0; i < aps.length; i++) for (let j = i + 1; j < aps.length; j++) {
    if (!aps[i].channel || String(aps[i].channel) !== String(aps[j].channel)) continue;
    const r = received([aps[i].x, aps[i].y], [aps[j].x, aps[j].y], walls, { ptDbm: aps[i].ptDbm ?? 20, gtDb: aps[i].gainDb ?? 0, grDb: aps[j].gainDb ?? 0, f, maxOrder });
    if (r.prDbm >= limits.none) out.push({ a: i, b: j, dbm: r.prDbm });
  }
  return out;
}
/** Rectangles of one colour merged along each row, for drawing: [{ color, x0, y0, x1, y1 }] in metres. */
export function colorRects(map, limits = DEFAULT_LIMITS) {
  const out = [];
  for (const row of map.rows) {
    let i = 0; const y0 = map.y0 + row.j * map.cell;
    while (i < map.nx) { const c = colorOf(row.dbm[i], limits); let k = i; while (k + 1 < map.nx && colorOf(row.dbm[k + 1], limits) === c) k++; out.push({ color: c, x0: map.x0 + i * map.cell, x1: map.x0 + (k + 1) * map.cell, y0, y1: y0 + map.cell }); i = k + 1; }
  }
  return out;
}
