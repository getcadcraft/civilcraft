/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — codes and numbers; the words a person reads come from the app's language file (rc.mesh.*) */
/**
 * mesh.js — welded mesh sheets laid in a slab or a wall (cc-rc, 0.14 MW.407). No DOM, no words. Millimetres. Our own layout rule from
 * the idea (sheets laid at the concrete cover, lapped, cut at the edges and round openings, listed to order); the sheet's wires, pitches
 * and sizes and the laps are TYPED, there is no table of standard sheets and no code lap rule here (results are for an engineer to check).
 *
 *   cleanSheetType(x)          → { ok, type } | { ok: false, code }       { name, dL, dC, pL, pC, length, width, ohL0, ohL1, ohC0, ohC1, outer }
 *       L wires run along the sheet's length (spaced pL across the width), C wires across it (spaced pC along the length); ohL0 / ohL1 = how
 *       far the L wires stick out past the first / last C wire, ohC0 / ohC1 = the same for the C wires; outer = which wires lie nearest the face.
 *   cleanMesh(x)               → { ok, layer } | { ok: false, code }       { type, lapSide, lapEnd, startCorner 0..3, stagger, shift [dx, dy], removed [i], moved { i: [dx, dy] } }
 *   LAYERS                     slab: bottom (face 0), top (face 1); wall: near (face 0), far (face 1)
 *   layMesh(F, el, key)        → laid layer: sheets as pieces in the panel frame (u, v), heights at the cover, counts, weights
 *   assignMarks(laids)         → marks M1, M2 (full sheets by type), M1a, M1b (cut sizes) over a whole structure; mutates the pieces
 *   meshList(laids)            → rows { mark, full, type, length, width, count, areaLaid, areaBought, weight, nL, nC } and totals
 *   meshWires(F, laid, piece)  → [[p0, p1, d, dir]] every wire of a piece as 3D end points
 * A sheet's index is its place in the order rows (from the start corner) then along the row, over the sheets that touch the laid area, so
 * "take out" and "move" name a sheet by that number.
 */

const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, max);
const bad = (code, vars = {}) => ({ ok: false, code, vars });
const EPS = 1e-6;

export const STEEL_DENSITY = 7850;   // kg/m³
export const MESH_LAYERS = { slab: ['bottom', 'top'], wall: ['near', 'far'] };
export const FACE_OF = { bottom: 0, top: 1, near: 0, far: 1 };
export const MAX_SHEETS = 5000;
export const MESH_OUTLINE_ABOVE = 500;   // above this many sheets the 3D view draws outlines only
/** Starting values for the form: plain round numbers, examples to be set to the engineer's own, not a standard. */
export const SHEET_EXAMPLE = Object.freeze({ name: '', dL: 8, dC: 8, pL: 200, pC: 200, length: 4800, width: 2400, ohL0: 0, ohL1: 0, ohC0: 0, ohC1: 0, outer: 'L' });
export const MESH_EXAMPLE = Object.freeze({ lapSide: 250, lapEnd: 250, startCorner: 0, stagger: false, shift: [0, 0], removed: [], moved: {} });

export function cleanSheetType(x) {
  if (!x || typeof x !== 'object') return bad('mesh-type');
  const D = SHEET_EXAMPLE, o = { name: text(x.name, 40) };
  for (const [k, lo, hi] of [['dL', 2, 32], ['dC', 2, 32], ['pL', 25, 600], ['pC', 25, 600], ['length', 500, 20000], ['width', 500, 6000]]) {
    const v = num(x[k] ?? D[k], lo, hi);
    if (v === null) return bad('mesh-type-' + k.toLowerCase(), { min: lo, max: hi });
    o[k] = v;
  }
  for (const k of ['ohL0', 'ohL1', 'ohC0', 'ohC1']) {
    const v = num(x[k] ?? 0, 0, 1000);
    if (v === null) return bad('mesh-type-oh', { min: 0, max: 1000 });
    o[k] = v;
  }
  if (o.ohL0 + o.ohL1 >= o.length || o.ohC0 + o.ohC1 >= o.width) return bad('mesh-type-oh', { min: 0, max: 1000 });
  o.outer = x.outer === 'C' ? 'C' : 'L';
  return { ok: true, type: o };
}

export function cleanMesh(x) {
  if (!x || typeof x !== 'object') return bad('mesh');
  const t = cleanSheetType(x.type);
  if (!t.ok) return t;
  const T = t.type, D = MESH_EXAMPLE;
  const lapSide = num(x.lapSide ?? D.lapSide, 0, T.width / 2), lapEnd = num(x.lapEnd ?? D.lapEnd, 0, T.length / 2);
  if (lapSide === null || lapEnd === null) return bad('mesh-lap', { sideMax: Math.floor(T.width / 2), endMax: Math.floor(T.length / 2) });
  const sc = Math.round(Number(x.startCorner ?? 0));
  const sh = Array.isArray(x.shift) && x.shift.length === 2 ? [num(x.shift[0], -1e5, 1e5), num(x.shift[1], -1e5, 1e5)] : [0, 0];
  if (sh.some((v) => v === null)) return bad('mesh-shift');
  const removed = [...new Set((Array.isArray(x.removed) ? x.removed : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < MAX_SHEETS))].sort((a, b) => a - b).slice(0, MAX_SHEETS);
  const moved = {};
  if (x.moved && typeof x.moved === 'object') for (const [k, v] of Object.entries(x.moved).slice(0, MAX_SHEETS)) {
    const i = Number(k);
    if (!Number.isInteger(i) || i < 0 || i >= MAX_SHEETS || !Array.isArray(v) || v.length !== 2) continue;
    const dx = num(v[0], -1e5, 1e5), dy = num(v[1], -1e5, 1e5);
    if (dx === null || dy === null || (dx === 0 && dy === 0)) continue;   // [0, 0] puts a sheet back where it was
    moved[i] = [dx, dy];
  }
  return { ok: true, layer: { type: T, lapSide, lapEnd, startCorner: sc >= 0 && sc <= 3 ? sc : 0, stagger: !!x.stagger, shift: sh, removed, moved } };
}

/** The `mesh` of a slab or a wall, layer by layer; a layer that is not a valid mesh is dropped (code says why). */
export function cleanMeshLayers(kind, m) {
  if (!m || typeof m !== 'object') return { mesh: null, dropped: [] };
  const out = {}, dropped = [];
  for (const key of MESH_LAYERS[kind] || []) {
    if (m[key] === null || m[key] === undefined) continue;
    const r = cleanMesh(m[key]);
    if (r.ok) out[key] = r.layer; else dropped.push({ layer: key, code: r.code, vars: r.vars });
  }
  return { mesh: Object.keys(out).length ? out : null, dropped };
}

// ---------------------------------------------------------------- laying

/** Rectangle a minus the rectangle b: up to four rectangles (all [x0, y0, x1, y1]). */
function minus(a, b) {
  if (b[0] >= a[2] - EPS || b[2] <= a[0] + EPS || b[1] >= a[3] - EPS || b[3] <= a[1] + EPS) return [a];
  const out = [];
  if (b[0] > a[0] + EPS) out.push([a[0], a[1], b[0], a[3]]);
  if (b[2] < a[2] - EPS) out.push([b[2], a[1], a[2], a[3]]);
  const x0 = Math.max(a[0], b[0]), x1 = Math.min(a[2], b[2]);
  if (b[1] > a[1] + EPS) out.push([x0, a[1], x1, b[1]]);
  if (b[3] < a[3] - EPS) out.push([x0, b[3], x1, a[3]]);
  return out;
}

/** Wires of a sheet type inside a piece [a0, b0, a1, b1] given in the sheet's own frame (a along its length, b across its width). */
function wiresIn(T, [a0, b0, a1, b1]) {
  const bs = [], as = [];
  for (let k = 0; ; k++) { const b = T.ohC0 + k * T.pL; if (b > T.width - T.ohC1 + EPS) break; if (b >= b0 - EPS && b <= b1 + EPS) bs.push(b); }
  for (let j = 0; ; j++) { const a = T.ohL0 + j * T.pC; if (a > T.length - T.ohL1 + EPS) break; if (a >= a0 - EPS && a <= a1 + EPS) as.push(a); }
  return { bs, as };
}
const wireArea = (d) => Math.PI * d * d / 4;

/**
 * Lays one mesh layer of a slab or wall. F = panelFrame(el). Returns
 *   { key, face, cover, type, lapSide, lapEnd, area: [u0, v0, u1, v1], pieces: [piece], sheets (touching the area), removed (taken out), dropped (slivers),
 *     heights: { outer, inner } (from the face, mm), n: { outer, inner } (through the thickness from face 0), areaLaid, steel kg of what is laid }
 *   piece = { sheet, row, col, rect: [u0, v0, u1, v1] (panel), local: [a0, b0, a1, b1] (sheet frame), length, width, full, nL, nC, wireLength, weight, mark }
 */
export function layMesh(F, el, key) {
  const m = el.mesh?.[key];
  if (!m) return null;
  const T = m.type, face = FACE_OF[key], wall = el.kind === 'wall';
  const cover = wall ? el.cover : face === 0 ? el.cover.bot : el.cover.top;
  const U = F.U, V = F.V, e = cover;
  const flipU = (m.startCorner & 1) === 1, flipV = (m.startCorner & 2) === 2;
  const W = U - 2 * e, H = V - 2 * e;
  const res = { key, face, cover, type: T, lapSide: m.lapSide, lapEnd: m.lapEnd, area: [e, e, U - e, V - e], flip: [flipU, flipV], pieces: [], sheets: 0, removed: 0, dropped: 0, tooMany: false };
  const dO = T.outer === 'L' ? T.dL : T.dC, dI = T.outer === 'L' ? T.dC : T.dL;
  res.heights = { outer: cover + dO / 2, inner: cover + dO + dI / 2 };
  res.n = face === 0 ? { outer: res.heights.outer, inner: res.heights.inner } : { outer: F.t - res.heights.outer, inner: F.t - res.heights.inner };
  res.areaLaid = 0; res.weight = 0;
  if (W <= 0 || H <= 0) return res;
  // panel (u, v) ↔ local (a, b) from the start corner
  const toLocal = (r) => [flipU ? U - e - r[2] : r[0] - e, flipV ? V - e - r[3] : r[1] - e, flipU ? U - e - r[0] : r[2] - e, flipV ? V - e - r[1] : r[3] - e];
  const toPanel = (r) => [flipU ? U - e - r[2] : e + r[0], flipV ? V - e - r[3] : e + r[1], flipU ? U - e - r[0] : e + r[2], flipV ? V - e - r[1] : e + r[3]];
  const holes = F.openings.map((o) => toLocal([o[0] - e, o[1] - e, o[2] + e, o[3] + e]));
  const sx = flipU ? -1 : 1, sy = flipV ? -1 : 1;
  const stepB = T.width - m.lapSide, stepA = T.length - m.lapEnd;
  const shA = m.shift[0] * sx, shB = m.shift[1] * sy;
  const removed = new Set(m.removed);
  const area = [0, 0, W, H];
  const j0 = Math.floor((-T.width - shB) / stepB) - 1, j1 = Math.ceil((H - shB) / stepB) + 1;
  let idx = 0;
  const cand = [];
  for (let j = j0; j <= j1; j++) {
    const sb = shB + j * stepB;
    if (sb + T.width <= EPS || sb >= H - EPS) continue;
    if (sb + stepB <= EPS || sb - stepB + T.width >= H - EPS) continue;   // the row before or after already covers up to this edge: not needed
    const half = m.stagger && ((j % 2) + 2) % 2 === 1 ? T.length / 2 : 0;
    const i0 = Math.floor((-T.length - shA + half) / stepA) - 1, i1 = Math.ceil((W - shA + half) / stepA) + 1;
    for (let i = i0; i <= i1; i++) {
      const sa = shA + i * stepA - half;
      if (sa + T.length <= EPS || sa >= W - EPS) continue;
      if (sa + stepA <= EPS || sa - stepA + T.length >= W - EPS) continue;
      cand.push({ row: j, col: i, sa, sb });
    }
    if (cand.length > MAX_SHEETS) { res.tooMany = true; break; }
  }
  if (cand.length > MAX_SHEETS) cand.length = MAX_SHEETS;
  for (const c of cand) {
    const k = idx++;
    const mv = m.moved[k];
    const sa = c.sa + (mv ? mv[0] * sx : 0), sb = c.sb + (mv ? mv[1] * sy : 0);
    res.sheets++;
    if (removed.has(k)) { res.removed++; continue; }
    const whole = [sa, sb, sa + T.length, sb + T.width];
    const clip = [Math.max(whole[0], area[0]), Math.max(whole[1], area[1]), Math.min(whole[2], area[2]), Math.min(whole[3], area[3])];
    if (clip[2] - clip[0] <= EPS || clip[3] - clip[1] <= EPS) continue;
    let parts = [clip];
    for (const h of holes) parts = parts.flatMap((p) => minus(p, h));
    const intact = parts.length === 1 && Math.abs(parts[0][0] - whole[0]) < EPS && Math.abs(parts[0][1] - whole[1]) < EPS && Math.abs(parts[0][2] - whole[2]) < EPS && Math.abs(parts[0][3] - whole[3]) < EPS;
    for (const p of parts) {
      const len = p[2] - p[0], wid = p[3] - p[1];
      if (len < T.pC - EPS || wid < T.pL - EPS) { res.dropped++; continue; }   // narrower than one pitch: not a sheet
      const local = [p[0] - sa, p[1] - sb, p[2] - sa, p[3] - sb];
      const { bs, as } = wiresIn(T, local);
      if (!bs.length || !as.length) { res.dropped++; continue; }
      const wireLength = bs.length * len + as.length * wid;
      const weight = (bs.length * len * wireArea(T.dL) + as.length * wid * wireArea(T.dC)) * STEEL_DENSITY * 1e-9;
      res.pieces.push({ sheet: k, row: c.row, col: c.col, rect: toPanel(p), local, length: len, width: wid, full: intact, nL: bs.length, nC: as.length, wireLength, weight, mark: '' });
      res.areaLaid += len * wid; res.weight += weight;
    }
  }
  return res;
}

const sizeKey = (T) => [T.dL, T.dC, T.pL, T.pC, T.length, T.width, T.ohL0, T.ohL1, T.ohC0, T.ohC1, T.outer].join('/');
const letters = (n) => { let s = ''; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(97 + r) + s; n = Math.floor((n - 1) / 26); } return s; };

/** Marks over a whole structure's laid layers: M1, M2 for full sheets by type; M1a, M1b … for the cut sizes of a type. Sets piece.mark. */
export function assignMarks(laids) {
  const typeMark = new Map(), cuts = new Map();
  const markOf = (T) => { const k = sizeKey(T); if (!typeMark.has(k)) { typeMark.set(k, 'M' + (typeMark.size + 1)); cuts.set(k, new Map()); } return typeMark.get(k); };
  for (const L of laids) if (L) markOf(L.type);   // the full sheets take their marks in the order the layers come
  for (const L of laids) {
    if (!L) continue;
    const k = sizeKey(L.type), base = markOf(L.type), cm = cuts.get(k);
    for (const p of L.pieces) {
      if (p.full) { p.mark = base; continue; }
      const ck = Math.round(p.length) + 'x' + Math.round(p.width) + ':' + p.nL + '/' + p.nC;
      if (!cm.has(ck)) cm.set(ck, base + letters(cm.size));
      p.mark = cm.get(ck);
    }
  }
  return laids;
}

/** The order list: one row per mark with its size and count, area laid, area bought (every piece comes from one whole sheet) and weight. */
export function meshList(laids) {
  const rows = new Map();
  for (const L of laids) {
    if (!L) continue;
    const T = L.type, full = T.length * T.width;
    for (const p of L.pieces) {
      const key = p.mark + '|' + Math.round(p.length) + 'x' + Math.round(p.width) + '|' + p.nL + '/' + p.nC;
      let r = rows.get(key);
      if (!r) { r = { mark: p.mark, full: p.full, type: T, length: p.length, width: p.width, nL: p.nL, nC: p.nC, count: 0, areaLaid: 0, areaBought: 0, weight: 0 }; rows.set(key, r); }
      r.count++; r.areaLaid += p.length * p.width; r.areaBought += full; r.weight += p.weight;
    }
  }
  const list = [...rows.values()].sort((a, b) => a.mark.localeCompare(b.mark, 'en', { numeric: true }));
  const totals = list.reduce((s, r) => ({ count: s.count + r.count, areaLaid: s.areaLaid + r.areaLaid, areaBought: s.areaBought + r.areaBought, weight: s.weight + r.weight }), { count: 0, areaLaid: 0, areaBought: 0, weight: 0 });
  return { rows: list, totals };
}

/** Every wire of a piece as end points in 3D: [[p0, p1, d, 'L' | 'C', outer]]. */
export function meshWires(F, L, piece) {
  const T = L.type;
  const [a0, b0] = piece.local, [u0, v0, u1, v1] = piece.rect;
  const { bs, as } = wiresIn(T, piece.local);
  const P = (u, v, n) => [F.O[0] + F.eu[0] * u + F.ev[0] * v + F.en[0] * n, F.O[1] + F.eu[1] * u + F.ev[1] * v + F.en[1] * n, F.O[2] + F.eu[2] * u + F.ev[2] * v + F.en[2] * n];
  const nL = T.outer === 'L' ? L.n.outer : L.n.inner, nC = T.outer === 'L' ? L.n.inner : L.n.outer;
  const out = [];
  // the piece's panel rectangle holds the local one mirrored or not: the local a runs from the rectangle's start edge in the layer's direction
  const fu = L.flip[0], fv = L.flip[1];
  const mapU = (a) => (fu ? u1 - (a - a0) : u0 + (a - a0)), mapV = (b) => (fv ? v1 - (b - b0) : v0 + (b - b0));
  for (const b of bs) out.push([P(fu ? u1 : u0, mapV(b), nL), P(fu ? u0 : u1, mapV(b), nL), T.dL, 'L', T.outer === 'L']);
  for (const a of as) out.push([P(mapU(a), fv ? v1 : v0, nC), P(mapU(a), fv ? v0 : v1, nC), T.dC, 'C', T.outer === 'C']);
  return out;
}
