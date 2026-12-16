/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words; the card writes them */
/**
 * ps-plates.js — several plates on one print stage. No DOM; millimetres, Z up. Plate 1 has its corner at 0,0 and the others stand
 * to its right, each the size of its printer's bed, with a margin between them. A plate may keep a printer of its own (a key of
 * ps-profiles.js); one that does not has the stage's bed. Where a function takes `bed`, it takes one bed for every plate, or the
 * function bedsOf() makes (plate index → bed, `.own` = how many plates may differ from the stage's). Something belongs to the plate its centre is over;
 * what is over no plate is "beside the plates" and is not printed. Imports only ps-arrange.js and ps-profiles.js.
 *
 *   plateMargin(bed) · plateStep(bed) · plateOrigin(i, bed) → [x, 0] · bedAt(bed, i) → [x, y, z]
 *   bedsOf(state, stageBed) → stageBed, or a function of the plate index when some plate has its own printer
 *   plateOf(box, bed, count) → plate index | null                       box: { min, max }
 *   cleanPlates(any) → { count, current, gap, bed: [x, y] | null, printers?: [key | null] } | null   null = this model has never used plates
 *   arrangePlates(sizes, bed, { gap }) → { plate: [i | null], at: [corner on its plate | null], count, oversize: [i] }
 *   parkSpots(sizes, bed, { from = 0, gap }) → [corner …]              a row in front of the plates
 *   piecePlates(items, bed, { first, gap }) → { plate, at, count, oversize, over }   one piece in the middle of each plate from `first` on;
 *                                          a loose item (`near` = its piece's index) goes beside that piece on the same plate
 *   looseGroups(tris) → [{ tris, min, max }]                           triangles joined by shared corners
 *   plateView(raw, bedOf) → the host ps-panel.js takes, showing the current plate only, in that plate's own coordinates
 *   plateLines(i, bed) → { outline: [x, y, x, y …], number: [x, y, x, y …] }   line segments to draw plate i (0-based)
 */
import { arrange } from './ps-arrange.js';
import { PRINTERS } from './ps-profiles.js';

export const MAX_PLATES = 100;
export const DEFAULT_GAP = 5;
const E = 0.01;

export const plateMargin = (bed) => Math.max(30, Math.round(bed[0] * 0.2));
export const plateStep = (bed) => bed[0] + plateMargin(bed);
export const bedAt = (bed, i) => (typeof bed === 'function' ? bed(i) : bed);
export function plateOrigin(i, bed) {
  if (typeof bed !== 'function') return [i * plateStep(bed), 0];
  let x = 0;
  for (let k = 0; k < i; k++) x += plateStep(bed(k));
  return [x, 0];
}
const printerKey = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(PRINTERS, v) ? v : null);

export function bedsOf(state, stageBed) {
  const own = state?.printers;
  if (!own) return stageBed;
  return Object.assign((i) => (own[i] ? PRINTERS[own[i]].bed : stageBed), { own: own.length });
}
const fitsBed = (s, bed) => s[0] <= bed[0] + E && s[1] <= bed[1] + E && (s[2] ?? 0) <= (bed[2] ?? Infinity) + E;

export function plateOf(box, bed, count) {
  const cx = (box.min[0] + box.max[0]) / 2, cy = (box.min[1] + box.max[1]) / 2;
  if (cx < -E) return null;
  for (let i = 0, x = 0; i < count; i++) {
    const b = bedAt(bed, i);
    if (cx - x <= b[0] + E && cx - x >= -E) return cy < -E || cy > b[1] + E ? null : i;
    x += plateStep(b);
  }
  return null;
}

export function cleanPlates(v) {
  if (!v || typeof v !== 'object' || !Number.isFinite(v.count)) return null;
  const count = Math.min(MAX_PLATES, Math.max(1, Math.round(v.count)));
  const current = Number.isFinite(v.current) ? Math.min(count - 1, Math.max(0, Math.round(v.current))) : 0;
  const gap = Number.isFinite(v.gap) ? Math.min(100, Math.max(0, v.gap)) : DEFAULT_GAP;
  const bed = Array.isArray(v.bed) && v.bed.length >= 2 && v.bed.slice(0, 2).every((n) => Number.isFinite(n) && n >= 10 && n <= 5000) ? [v.bed[0], v.bed[1]] : null;
  const printers = Array.isArray(v.printers) ? Array.from({ length: count }, (_, i) => printerKey(v.printers[i])) : [];
  return { count, current, gap, bed, ...(printers.some(Boolean) ? { printers } : {}) };
}

/** Plate after plate, each filled by the single bed's own packer; what one plate leaves over goes to the next. */
export function arrangePlates(sizes, bed, { gap = DEFAULT_GAP } = {}) {
  const plate = sizes.map(() => null), at = sizes.map(() => null), oversize = [], own = bed.own || 0;
  let rest = [];
  // too large for every plate there is, and for the stage's own bed that new plates get
  sizes.forEach((s, i) => { let fits = false; for (let k = 0; k <= own && !fits; k++) fits = fitsBed(s, bedAt(bed, k)); if (fits) rest.push(i); else oversize.push(i); });
  let count = 0;
  for (let k = 0; rest.length && k < MAX_PLATES; k++) {
    const b = bedAt(bed, k), here = rest.filter((i) => fitsBed(sizes[i], b));
    // sizes a hair over the bed (rounding of the model's metres) are held to the bed, so the packer takes them
    const lay = arrange(here.map((i) => [Math.min(sizes[i][0], b[0]), Math.min(sizes[i][1], b[1]), 0]), b, { gap });
    here.forEach((i, n) => { if (lay.at[n]) { plate[i] = k; at[i] = lay.at[n]; } });
    if (lay.placed) { rest = rest.filter((i) => plate[i] === null); count = k + 1; }
    else if (k >= own) break;
  }
  // what fitted only a plate that is already full
  if (count < MAX_PLATES) oversize.push(...rest);
  return { plate, at, count, oversize: oversize.sort((p, q) => p - q) };
}

export function parkSpots(sizes, bed, { from = 0, gap = DEFAULT_GAP } = {}) {
  let x = from;
  return sizes.map((s) => { const spot = [x, -plateMargin(bed) - s[1]]; x += s[0] + gap; return spot; });
}

/**
 * One piece per plate. items: [{ size: [w, d, h], near?: index of the piece it belongs beside }]. A piece goes square in the middle of
 * plate `first` + k (k = 0, 1 … in order); a loose item (a pin) beside its piece on that piece's plate, not touching it.
 * plate[i] = plate index | null; at[i] = the item's corner on its plate | null; count = plates needed (never under `first`);
 * oversize = pieces larger than the bed; over = items left out for want of room (MAX_PLATES, or no free spot beside the piece).
 * Those with plate null stay beside the plates.
 */
export function piecePlates(items, bed, { first = 0, gap = DEFAULT_GAP } = {}) {
  const plate = items.map(() => null), at = items.map(() => null), oversize = [], over = [];
  let n = Math.max(0, first);
  items.forEach((it, i) => {
    if (it.near !== undefined && it.near !== null) return;
    let m = n;
    while (m < (bed.own || 0) && !fitsBed(it.size, bedAt(bed, m))) m++;   // a plate with a smaller printer is passed over
    const b = bedAt(bed, m);
    if (!fitsBed(it.size, b)) { oversize.push(i); return; }
    if (m >= MAX_PLATES) { over.push(i); return; }
    plate[i] = m; n = m + 1;
    at[i] = [(b[0] - it.size[0]) / 2, (b[1] - it.size[1]) / 2];
  });
  items.forEach((it, i) => {
    if (it.near === undefined || it.near === null) return;
    const j = it.near, host = items[j];
    if (host === undefined || plate[j] === null) { over.push(i); return; }
    const [w, d] = it.size, [hx, hy] = at[j], [hw, hd] = host.size, b = bedAt(bed, plate[j]);
    const tries = [[hx + hw + gap, hy], [hx - gap - w, hy], [hx, hy + hd + gap], [hx, hy - gap - d]];
    const spot = (it.size[2] ?? 0) <= (b[2] ?? Infinity) + E && tries.find(([x, y]) => x >= -E && y >= -E && x + w <= b[0] + E && y + d <= b[1] + E);
    if (!spot) { over.push(i); return; }
    plate[i] = plate[j]; at[i] = spot;
  });
  return { plate, at, count: Math.max(first, n), oversize, over };
}

export function looseGroups(tris) {
  const parent = tris.map((_, i) => i), find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const seen = new Map();
  tris.forEach((t, i) => {
    for (const p of t) {
      const k = Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000) + ',' + Math.round(p[2] * 1000);
      const j = seen.get(k);
      if (j === undefined) seen.set(k, i); else parent[find(i)] = find(j);
    }
  });
  const groups = new Map();
  tris.forEach((t, i) => {
    const r = find(i);
    let g = groups.get(r);
    if (!g) groups.set(r, g = { tris: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    g.tris.push(t);
    for (const p of t) for (let k = 0; k < 3; k++) { if (p[k] < g.min[k]) g.min[k] = p[k]; if (p[k] > g.max[k]) g.max[k] = p[k]; }
  });
  return [...groups.values()];
}

/**
 * raw is a host with `plates`: { get() → stored value, set(value), trisOf(ids) → tris, looseTris() → tris, … }. A model that has
 * never used plates (get() gives nothing) is handed through untouched: everything is on the one bed, as before.
 */
export function plateView(raw, bedOf) {
  const state = () => cleanPlates(raw.plates.get());
  const cur = () => state()?.current ?? 0;
  const shiftBox = (o, dx) => (dx ? { ...o, min: [o.min[0] - dx, o.min[1], o.min[2]], max: [o.max[0] - dx, o.max[1], o.max[2]] } : o);
  const shiftTris = (tris, dx) => (dx ? tris.map((t) => { const u = t.map((p) => [p[0] - dx, p[1], p[2]]); if (t.color) u.color = t.color; return u; }) : tris);   // a color (MW.882) goes with its triangle

  /** Every plate as { objects, tris(), count }, and what is beside them (world coordinates). One read of the model for all. */
  function all() {
    const s = state(), objs = raw.objects();
    if (!s) return { plates: [{ objects: objs, tris: () => raw.plate() }], beside: [] };
    const bed = bedOf(), mine = Array.from({ length: s.count }, () => []), beside = [];
    for (const o of objs) { const i = plateOf(o, bed, s.count); if (i === null) beside.push(o); else mine[i].push(o); }
    let loose = null;
    const looseOn = (i) => { loose ??= looseGroups(raw.plates.looseTris()); return loose.filter((g) => plateOf(g, bed, s.count) === i).flatMap((g) => g.tris); };
    return {
      beside,
      plates: mine.map((list, i) => {
        const dx = plateOrigin(i, bed)[0];
        return { objects: list.map((o) => shiftBox(o, dx)), tris: () => shiftTris([...(list.length ? raw.plates.trisOf(list.map((o) => o.id)) : []), ...looseOn(i)], dx) };
      }),
    };
  }
  const here = () => { const a = all(); return a.plates[Math.min(cur(), a.plates.length - 1)]; };
  const offset = () => (state() ? plateOrigin(cur(), bedOf())[0] : 0);

  return {
    ...raw,
    all,
    objects: () => here().objects,
    plate: () => here().tris(),
    objectTris: (id) => shiftTris(raw.objectTris?.(id) || [], offset()),
    place: (name, tris, opts) => raw.place(name, tris, { ...opts, at: [opts.at[0] + offset(), opts.at[1]] }),
    moveTo: (id, x, y) => raw.moveTo(id, x + offset(), y),
  };
}

// seven strokes of a figure on a 1 × 2 cell: top, upper right, lower right, bottom, lower left, upper left, middle
const STROKES = [[0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 1, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 1, 0, 2], [0, 1, 1, 1]];
const FIGURES = ['012345', '12', '01643', '01623', '5612', '05623', '056234', '012', '0123456', '012356'];

export function plateLines(i, bed) {
  const own = bedAt(bed, i), [x, y] = plateOrigin(i, bed), w = own[0], d = own[1], m = plateMargin(own);
  const outline = [x, y, x + w, y, x + w, y, x + w, y + d, x + w, y + d, x, y + d, x, y + d, x, y];
  const text = String(i + 1), u = m * 0.36, wide = text.length * u * 1.5 - u * 0.5, number = [];
  [...text].forEach((ch, k) => {
    const x0 = x + w / 2 - wide / 2 + k * u * 1.5, y0 = y - m * 0.86;
    for (const s of FIGURES[Number(ch)]) { const [ax, ay, bx, by] = STROKES[Number(s)]; number.push(x0 + ax * u, y0 + ay * u, x0 + bx * u, y0 + by * u); }
  });
  return { outline, number };
}
