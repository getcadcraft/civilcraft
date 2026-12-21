/* SPDX-License-Identifier: Apache-2.0 */
/**
 * finishes.js — the ONE finishes model: what covers the floor, the walls and the ceiling of each room, and what that takes
 * (0.10 BK.29, BK.39, BK.47; session bk-r3-schedules-10). Host-free: imports only rules.js beside it, no DOM, one unit in and
 * the same unit out (BimCraft: mm, mm², mm³). Canonical in lib/quantities/, copied by `node tools/quantities/sync.mjs`.
 *
 * THE DOCUMENT a project keeps (BimCraft: property set CadCraft_Finishes on IfcProject):
 *   { format: 'cadcraft-finishes', version: 1,
 *     finishes: [{ id, name, kind: 'tile' | 'sheet' | 'coat' | 'board', thickness, code?,
 *                  tile?: { length, width, joint, waste (percent),              only for kind 'tile'
 *                           offcuts?: true (take cuts from earlier leftovers), directed?: true (the tile has a marked direction: never turned),
 *                           density? (grout, kg per litre), adhesive? (kg per m²), pack? (spacers in a pack) },
 *                  coat?: { coats, primer, cover, primerCover (m² per litre), cans: [litres…], waste (percent) },   only for kind 'coat'
 *                  rolls?: { width, length, repeat, match, trim },                only for kind 'sheet' sold in rolls (rolls.js)
 *                  substrate?: { name, thickness } }…],                           what goes under it (screed, backing board, plaster)
 *     rooms: { <room key>: { floor?: finish id, walls?: finish id, ceiling?: finish id, skirting?: { name, height, stock?: stock length, caps?: 'door' | 'none' (either one asks for the pieces),
 *                            wet?: { height, cover? (m² per liter), coats?, band? (width) }, floorStart?: 'br' | 'tl' | 'tr' | 'centre' | 'joint' (the straight floor grid's start; none = the lowest corner), start?: edge number the paper starts on (0 = the first),
 *                            pattern?: 'brick' | 'diagonal' (how the floor tile is laid; none = a straight grid) } },
 *     casings?: casings.js settings (written only when door casings are counted),
 *     zones: [{ id, name, room: <room key>, surface: 'wall' | 'floor' | 'ceiling', finish: finish id,
 *               from, to,            wall zone: a band between two heights above the floor, on …
 *               walls?: [wall key…], … these walls of the room (none = every wall of the room)
 *               area }…] }           floor or ceiling zone: a typed area, taken out of the room's own finish
 *   A room key and a wall key are the host's own stable names (BimCraft: GlobalIds).
 *
 * WHAT IS MEASURED, AND HOW (stated in the schedules' note; the host shows FINISH_RULES through its language file):
 *   wall      each stretch of wall on the room's side: its length along the room × the height the finish covers, less the
 *             doors and windows in that stretch (the part of each inside the covered height). The project's measurement method
 *             decides which openings are too small to deduct ('finish.wall'), tested on the part inside the covered height.
 *   floor     the room inside its wall faces, less the islands inside it. ceiling: the same, by the method's 'finish.ceiling'.
 *   skirting  the room's wall length less the width of its doors.
 *             pieces (when asked, `pieces` on the row): inside and outside corners where the outline turns by 30 degrees or more (toward or away
 *             from the room, by the sign of the turn against the ring's own winding; islands give outside corners; a separator's ends give none),
 *             end caps where a piece stops at a door, joiners = ceil(run / stock) - 1 on each straight run, stock lengths by stockPieces.
 *   bags      a substrate with `bagYield` (liters a bag gives): ceil(volume in liters x (1 + waste) / yield); none typed, none counted.
 *   wet room  a row `waterproofing`: floor + walls less doors and the part of windows inside the height; liters = area x coats / cover; band =
 *             floor edge less doors + inside corners x height. Starting figures are ours.
 *   tiles     laid as a grid from one corner of the surface (the lowest corner of its box), one joint between tiles. A tile
 *             wholly on the surface is a WHOLE tile; a tile partly on it (an edge, a corner, round an opening) is a CUT tile.
 *             Tiles to order = (whole + cut) × (1 + waste), rounded up: every cut tile is counted as a new tile, offcuts are
 *             not reused unless the finish says `offcuts`. A surface with typed zones taken out of it, or over CELL_LIMIT tiles, is counted from its area
 *             instead and marked `estimated`.
 *   substrate volume = net area × the substrate's thickness. The finish's own volume = net area × its thickness.
 *   offcuts   one pool of leftovers per finish, over its surfaces in order, the largest cuts of a surface first: a cut piece (its
 *             bounding size) is taken from a leftover that is large enough in both directions, one joint lost to the saw; a tile is
 *             turned a quarter only when it has no marked direction. Each piece taken that way is one tile saved.
 *   grout     joint length (from the set-out: every joint once, the joint round the edge included once) × joint width × tile
 *             thickness (the finish's thickness; none typed = no grout figure); kg = litres × the typed density.
 *   adhesive  net area × the typed rate. spacers: one where joints meet inside the surface.
 *   paint     litres = net area × coats ÷ coverage × (1 + waste); primer = one coat at its own coverage. Cans: the fewest that
 *             cover the litres, and of those the ones that leave least over.
 *             The start values of density, rate, pack, coats, coverage and can sizes are OURS: check the product sheet.
 *
 *   cleanFinishes(raw) → { doc, errors: [{ code, at }] }     never throws; a wrong entry is left out and named
 *   emptyFinishes() · finishById(doc, id)
 *   tileCount({ outer, holes, tile }) → { whole, cut, cells, estimated }
 *   tilesToOrder({ whole, cut }, wastePct) → n
 *   surfaceOf(finish, measure, { outer, holes, estimate }) → { gross, deductions, net, tiles, substrate, volume }
 *   roomFinishes(doc, rooms, { rules, setOut }) → { rows, totals }
 *       setOut = lib/finishes tiles.js setOut (handed in by the host): needed for brick and diagonal floors, offcuts and the joint
 *       length; without it a patterned floor is counted straight and marked estimated, and joints come from the area.
 *       rows also carry `materials` (tile) or `paint` (coat); totals the same, summed.
 *       rooms = [{ key, floor: { outer, holes } | null, ceiling: { outer, holes } | null, height,
 *                  edges: [{ wall (key | null), length, height? (the wall's own, when lower than the room), openings: [{ id, offset, width, sill, height, door }…] }…] }…]
 *       rows  = [{ room, surface: 'floor' | 'wall' | 'ceiling' | 'skirting', wall, zone, finish (the finish | null), name,
 *                  from, to, length, gross, deductions, net, tiles, substrate, volume, openings: [id…] }…]
 *       totals = [{ finish, name, kind, net, tiles: { whole, cut, order, estimated } | null, substrate: { name, volume } | null, volume, rows }…]
 */
import { cleanRolls } from './rolls.js';
import { cleanCasings, stockPieces } from './casings.js';
import { measure, wallSide, outlineArea, addMeasures, deducts } from './rules.js';

export const FINISH_FORMAT = 'cadcraft-finishes';
export const FINISH_VERSION = 1;
export const FINISH_KINDS = ['tile', 'sheet', 'coat', 'board'];
export const SURFACES = ['floor', 'wall', 'ceiling'];
export const LIMITS = { finishes: 500, zones: 2000, rooms: 20000, name: 80, id: 64, walls: 200 };
export const CELL_LIMIT = 250000;
export const FLOOR_PATTERNS = ['brick', 'diagonal'];
export const TILE_DEFAULTS = Object.freeze({ density: 1.6, adhesive: 4, pack: 100 });   // ours: check the product sheet
export const COAT_DEFAULTS = Object.freeze({ coats: 2, primer: false, cover: 10, primerCover: 8, cans: Object.freeze([2.5, 10]), waste: 0 });   // ours: check the product sheet
export const CAN_SIZES = 6;
export const FINISH_RULES = ['wall', 'floor', 'ceiling', 'skirting', 'tiles', 'substrate'];

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const tidy = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const pos = (v, max = 1e7) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max;
const zeroPos = (v, max = 1e7) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const ID_RE = /^[A-Za-z0-9_$.:-]{1,64}$/;

export const emptyFinishes = () => ({ format: FINISH_FORMAT, version: FINISH_VERSION, finishes: [], rooms: {}, zones: [] });
export const finishById = (doc, id) => (doc?.finishes || []).find((f) => f.id === id) || null;

export function cleanFinishes(raw) {
  const doc = emptyFinishes(), errors = [];
  const bad = (code, at) => errors.push({ code, at: String(at) });
  if (!plain(raw)) return { doc, errors };
  if (raw.format !== undefined && raw.format !== FINISH_FORMAT) { bad('format', 'format'); return { doc, errors }; }
  const ids = new Set();
  for (const f of (Array.isArray(raw.finishes) ? raw.finishes : []).slice(0, LIMITS.finishes)) {
    const at = 'finish ' + (plain(f) ? tidy(f.name || f.id, 40) : '?');
    if (!plain(f) || typeof f.id !== 'string' || !ID_RE.test(f.id) || ids.has(f.id)) { bad('finish_id', at); continue; }
    const name = tidy(f.name, LIMITS.name);
    if (!name) { bad('finish_name', at); continue; }
    if (!FINISH_KINDS.includes(f.kind)) { bad('finish_kind', at); continue; }
    if (!zeroPos(f.thickness ?? 0, 1e4)) { bad('finish_thickness', at); continue; }
    const out = { id: f.id, name, kind: f.kind, thickness: f.thickness ?? 0 };
    if (typeof f.code === 'string' && tidy(f.code, 40)) out.code = tidy(f.code, 40);
    if (f.kind === 'tile') {
      const t = f.tile;
      if (!plain(t) || !pos(t.length, 1e5) || !pos(t.width, 1e5) || !zeroPos(t.joint ?? 0, 1e3) || !zeroPos(t.waste ?? 0, 100)) { bad('finish_tile', at); continue; }
      out.tile = { length: t.length, width: t.width, joint: t.joint ?? 0, waste: t.waste ?? 0 };
      // written only when set: a project saved before reads as it did
      if (t.offcuts === true) out.tile.offcuts = true;
      if (t.directed === true) out.tile.directed = true;
      let wrong = false;
      for (const [k, ok] of [['density', (v) => pos(v, 20)], ['adhesive', (v) => zeroPos(v, 100)], ['pack', (v) => Number.isInteger(v) && v >= 1 && v <= 100000]]) {
        if (t[k] === undefined || t[k] === null) continue;
        if (ok(t[k])) out.tile[k] = t[k]; else wrong = true;
      }
      if (wrong) { bad('finish_materials', at); continue; }
    }
    if (f.kind === 'coat' && f.coat !== undefined && f.coat !== null) {
      const c = cleanCoat(f.coat);
      if (!c) { bad('finish_coat', at); continue; }
      out.coat = c;
    }
    if (f.rolls !== undefined && f.rolls !== null) {
      const ro = f.kind === 'sheet' ? cleanRolls(f.rolls) : null;
      if (!ro) { bad('finish_rolls', at); continue; }
      out.rolls = ro;   // written only when set: a project saved before reads as it did
    }
    if (f.substrate !== undefined && f.substrate !== null) {
      const s = f.substrate;
      if (!plain(s) || !tidy(s.name, LIMITS.name) || !pos(s.thickness, 1e4)) { bad('finish_substrate', at); continue; }
      out.substrate = { name: tidy(s.name, LIMITS.name), thickness: s.thickness };
      // bags (written only when typed; a finish of kind coat or board is left alone): liters of mixed material one bag gives, and the waste on top
      if (s.bagYield !== undefined && s.bagYield !== null && (f.kind === 'tile' || f.kind === 'sheet')) {
        if (pos(s.bagYield, 1e5)) out.substrate.bagYield = s.bagYield; else { bad('finish_bags', at); continue; }
        if (s.waste !== undefined && s.waste !== null && s.waste !== 0) { if (zeroPos(s.waste, 100)) out.substrate.waste = s.waste; else { bad('finish_bags', at); continue; } }
      }
    }
    ids.add(f.id);
    doc.finishes.push(out);
  }
  const key = (k) => (typeof k === 'string' && k.length >= 1 && k.length <= LIMITS.id && !/[\u0000-\u001f]/.test(k) ? k : null);
  const src = plain(raw.rooms) ? raw.rooms : {};
  for (const k of Object.keys(src).slice(0, LIMITS.rooms)) {
    const r = src[k], at = 'room ' + k.slice(0, 40);
    if (!key(k) || !plain(r)) { bad('room', at); continue; }
    const out = {};
    for (const s of ['floor', 'walls', 'ceiling']) {
      if (r[s] === undefined || r[s] === null || r[s] === '') continue;
      if (ids.has(r[s])) out[s] = r[s]; else bad('room_finish', at + ' ' + s);
    }
    if (r.skirting !== undefined && r.skirting !== null) {
      if (plain(r.skirting) && tidy(r.skirting.name, LIMITS.name) && pos(r.skirting.height, 1e4)) {
        out.skirting = { name: tidy(r.skirting.name, LIMITS.name), height: r.skirting.height };
        // pieces (written only when typed; counting them starts when either is set)
        if (r.skirting.stock !== undefined && r.skirting.stock !== null) { if (pos(r.skirting.stock, 1e5)) out.skirting.stock = r.skirting.stock; else bad('room_skirting', at); }
        if (r.skirting.caps !== undefined && r.skirting.caps !== null) { if (r.skirting.caps === 'door' || r.skirting.caps === 'none') out.skirting.caps = r.skirting.caps; else bad('room_skirting', at); }
      } else bad('room_skirting', at);
    }
    if (r.wet !== undefined && r.wet !== null) {
      const w = r.wet;
      if (plain(w) && pos(w.height, 1e5) && (w.cover === undefined || w.cover === null || pos(w.cover, 1000)) && (w.coats === undefined || w.coats === null || (Number.isInteger(w.coats) && w.coats >= 1 && w.coats <= 20)) && (w.band === undefined || w.band === null || zeroPos(w.band, 1e4))) {
        out.wet = { height: w.height };
        if (w.cover > 0) out.wet.cover = w.cover;
        if (w.coats > 0) out.wet.coats = w.coats;
        if (w.band > 0) out.wet.band = w.band;
      } else bad('room_wet', at);
    }
    if (r.start !== undefined && r.start !== null && r.start !== 0) {
      if (Number.isInteger(r.start) && r.start > 0 && r.start < 1e4) out.start = r.start; else bad('room_start', at);   // the edge the paper starts on
    }
    if (r.floorStart !== undefined && r.floorStart !== null && r.floorStart !== 'bl') {
      if (['br', 'tl', 'tr', 'centre', 'joint'].includes(r.floorStart)) out.floorStart = r.floorStart; else bad('room_floorstart', at);   // where the straight floor grid starts (Best start); the corner start is not written
    }
    if (r.pattern !== undefined && r.pattern !== null && r.pattern !== '' && r.pattern !== 'grid') {
      if (FLOOR_PATTERNS.includes(r.pattern)) out.pattern = r.pattern; else bad('room_pattern', at);
    }
    if (Object.keys(out).length) doc.rooms[k] = out;
  }
  const zids = new Set();
  for (const z of (Array.isArray(raw.zones) ? raw.zones : []).slice(0, LIMITS.zones)) {
    const at = 'zone ' + (plain(z) ? tidy(z.name || z.id, 40) : '?');
    if (!plain(z) || typeof z.id !== 'string' || !ID_RE.test(z.id) || zids.has(z.id)) { bad('zone_id', at); continue; }
    const name = tidy(z.name, LIMITS.name);
    if (!name || !key(z.room) || !SURFACES.includes(z.surface) || !ids.has(z.finish)) { bad('zone', at); continue; }
    const out = { id: z.id, name, room: z.room, surface: z.surface, finish: z.finish };
    if (z.surface === 'wall') {
      if (!zeroPos(z.from ?? 0, 1e6) || !pos(z.to, 1e6) || !(z.to > (z.from ?? 0))) { bad('zone_band', at); continue; }
      out.from = z.from ?? 0; out.to = z.to;
      if (Array.isArray(z.walls) && z.walls.length) { const w = [...new Set(z.walls.map(key).filter(Boolean))].slice(0, LIMITS.walls); if (w.length) out.walls = w; }
    } else {
      if (!pos(z.area, 1e13)) { bad('zone_area', at); continue; }
      out.area = z.area;
    }
    zids.add(z.id);
    doc.zones.push(out);
  }
  if (raw.casings !== undefined && raw.casings !== null) {
    const c = cleanCasings(raw.casings);
    if (c) doc.casings = c; else bad('casings', 'casings');
  }
  return { doc, errors };
}

/** The paint figures of a coat finish: what is typed, the rest from our start values; null when something typed cannot be used. */
export function cleanCoat(raw) {
  if (!plain(raw)) return null;
  const d = COAT_DEFAULTS;
  const coats = raw.coats ?? d.coats, cover = raw.cover ?? d.cover, primerCover = raw.primerCover ?? d.primerCover, waste = raw.waste ?? d.waste;
  const cans = raw.cans ?? d.cans;
  if (!Number.isInteger(coats) || coats < 1 || coats > 20 || !pos(cover, 1000) || !pos(primerCover, 1000) || !zeroPos(waste, 100)) return null;
  if (!Array.isArray(cans) || !cans.length || cans.length > CAN_SIZES || !cans.every((v) => pos(v, 10000) && v >= 0.05)) return null;
  return { coats, primer: raw.primer === true, cover, primerCover, cans: [...new Set(cans)].sort((a, b) => a - b), waste };
}

/** The fewest cans that hold `litres`, and of those the ones with least over → [{ size, n }] largest first. */
export function fewestCans(litres, sizes) {
  const list = [...new Set(sizes)].filter((s) => s > 0).sort((a, b) => b - a);
  if (!(litres > 1e-9) || !list.length) return [];
  const big = list[0], eps = 1e-9 * Math.max(1, litres);
  const n = Math.ceil((litres - eps) / big);   // no choice of cans can be fewer than this
  const free = Math.min(n, 12), base = (n - free) * big;   // all but the last dozen are the largest can
  let best = null;
  const pick = new Array(list.length).fill(0);
  const walk = (i, left, total) => {
    if (i === list.length - 1) {
      pick[i] = left;
      const sum = total + left * list[i];
      if (sum + eps >= litres && (!best || sum < best.sum - eps)) best = { sum, pick: pick.slice() };
      return;
    }
    for (let k = left; k >= 0; k--) { pick[i] = k; walk(i + 1, left - k, total + k * list[i]); }
  };
  walk(0, free, base);
  best.pick[0] += n - free;
  return list.map((size, i) => ({ size, n: best.pick[i] })).filter((c) => c.n > 0);
}

/** Leftovers of one tile: `take(pieces)` → how many of these cut pieces came out of a leftover instead of a new tile. */
export function offcutPool(tile) {
  const joint = tile.joint > 0 ? tile.joint : 0, W = tile.length, H = tile.width, eps = 1e-6 * Math.max(W, H);
  const free = [];
  const keep = (w, h) => { if (w > eps && h > eps) free.push({ w, h }); };
  const split = (r, w, h) => {
    const rw = r.w - w - joint, rh = r.h - h - joint;
    // cut across the leftover one way or the other: the way that keeps the larger single piece
    if (Math.max(rw * r.h, w * rh) >= Math.max(rw * h, r.w * rh)) { keep(rw, r.h); keep(w, rh); } else { keep(rw, h); keep(r.w, rh); }
  };
  const fits = (r, w, h) => w <= r.w + eps && h <= r.h + eps;
  return {
    take(pieces) {
      let saved = 0;
      for (const p of [...pieces].sort((a, b) => b.w * b.h - a.w * a.h || b.w - a.w)) {
        let at = -1, turned = false;
        for (let i = 0; i < free.length; i++) {
          const straight = fits(free[i], p.w, p.h), other = !tile.directed && fits(free[i], p.h, p.w);
          if (!straight && !other) continue;
          if (at < 0 || free[i].w * free[i].h < free[at].w * free[at].h) { at = i; turned = !straight; }
        }
        const from = at < 0 ? { w: W, h: H } : free.splice(at, 1)[0];
        if (at >= 0) saved++;
        split(from, turned ? p.h : p.w, turned ? p.w : p.h);
      }
      return saved;
    },
  };
}

// ---------------------------------------------------------------------------------------------- tiles
const polyArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return Math.abs(s) / 2; };
/** The part of a polygon inside an axis-aligned box (Sutherland–Hodgman against its four sides): its area. */
function clipArea(poly, x0, y0, x1, y1) {
  let p = poly;
  const cut = (inside, cross) => {
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cross(a, b));
    }
    p = out;
  };
  const atX = (x) => (a, b) => [x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])];
  const atY = (y) => (a, b) => [a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y];
  cut((q) => q[0] >= x0, atX(x0)); if (p.length < 3) return 0;
  cut((q) => q[0] <= x1, atX(x1)); if (p.length < 3) return 0;
  cut((q) => q[1] >= y0, atY(y0)); if (p.length < 3) return 0;
  cut((q) => q[1] <= y1, atY(y1)); if (p.length < 3) return 0;
  return polyArea(p);
}
/**
 * Whole and cut tiles on a surface: `outer` its outline, `holes` what is cut out of it (openings, islands), both as point lists
 * in the surface's own plane. The grid starts at the lowest corner of the outline's box.
 */
export function tileCount({ outer, holes = [], tile }) {
  const none = { whole: 0, cut: 0, cells: 0, estimated: false };
  if (!Array.isArray(outer) || outer.length < 3 || !tile || !(tile.length > 0) || !(tile.width > 0)) return none;
  const j = tile.joint > 0 ? tile.joint : 0, px = tile.length + j, py = tile.width + j;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of outer) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  const eps = 1e-6 * Math.max(px, py);
  const nx = Math.max(1, Math.ceil((x1 - x0 - eps) / px)), ny = Math.max(1, Math.ceil((y1 - y0 - eps) / py));
  const full = tile.length * tile.width;
  if (nx * ny > CELL_LIMIT) {
    const net = Math.max(0, polyArea(outer) - holes.reduce((s, h) => s + polyArea(h), 0));
    return { whole: 0, cut: Math.ceil(net / (px * py)), cells: nx * ny, estimated: true };
  }
  const tiny = full * 1e-6;
  let whole = 0, cut = 0;
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const ax = x0 + ix * px, ay = y0 + iy * py, bx = ax + tile.length, by = ay + tile.width;
      let a = clipArea(outer, ax, ay, bx, by);
      if (a <= tiny) continue;
      for (const h of holes) { if (a <= tiny) break; a -= clipArea(h, ax, ay, bx, by); }
      if (a <= tiny) continue;
      if (a >= full - tiny) whole++; else cut++;
    }
  }
  return { whole, cut, cells: nx * ny, estimated: false };
}
export const tilesToOrder = (count, wastePct = 0) => Math.ceil(((count.whole || 0) + (count.cut || 0)) * (1 + (wastePct > 0 ? wastePct : 0) / 100) - 1e-9);

/** Bags of a substrate: ceil(liters x (1 + waste) / liters one bag gives); null when no yield is typed (never a made-up default). volume in mm³. */
export function bagsOf(volume, substrate) {
  const y = substrate?.bagYield;
  if (!(y > 0)) return null;
  if (!(volume > 0)) return 0;
  return Math.ceil(volume / 1e6 * (1 + (substrate.waste > 0 ? substrate.waste : 0) / 100) / y - 1e-9);
}

/** One surface under one finish: the areas as measured, the tiles when it is tiled, the substrate under it, its own volume. */
export function surfaceOf(finish, m, { outer = null, holes = [], estimate = false, pattern = null, floorStart = null, setOut = null } = {}) {
  const out = { gross: m.gross, deductions: m.deductions, net: m.net, tiles: null, substrate: null, volume: 0 };
  if (!finish) return out;
  out.volume = m.net * (finish.thickness || 0);
  if (finish.substrate) {
    out.substrate = { name: finish.substrate.name, thickness: finish.substrate.thickness, volume: m.net * finish.substrate.thickness };
    if (finish.substrate.bagYield > 0) out.substrate.bags = bagsOf(out.substrate.volume, finish.substrate);
  }
  if (finish.kind === 'tile' && finish.tile && m.net > 0) {
    const T = finish.tile, pitch = (T.length + T.joint) * (T.width + T.joint);
    const measured = !!outer && !estimate;
    const laid = measured && setOut ? setOut({ shape: { outer, holes }, tile: T, setout: { pattern: pattern || 'grid', ...(floorStart ? { floorStart } : {}) }, list: false }) : null;
    let c;
    if (!measured) c = { whole: 0, cut: Math.ceil(m.net / pitch - 1e-9), cells: 0, estimated: true };
    else if ((pattern || floorStart) && laid) c = laid;
    else c = tileCount({ outer, holes, tile: T });
    if ((pattern || floorStart) && !laid) c = { ...c, estimated: true };
    out.tiles = { whole: c.whole, cut: c.cut, order: tilesToOrder(c, T.waste), wastePct: T.waste, estimated: !!c.estimated };
    const exact = laid && !laid.estimated;
    const joint = exact ? laid.jointLength : m.net * (1 / (T.length + T.joint) + 1 / (T.width + T.joint));
    const grout = finish.thickness > 0 ? joint * T.joint * finish.thickness : null;
    out.materials = {
      jointLength: joint, grout, groutKg: grout === null ? null : grout / 1e6 * (T.density ?? TILE_DEFAULTS.density),
      adhesive: m.net / 1e6 * (T.adhesive ?? TILE_DEFAULTS.adhesive), spacers: exact ? laid.crossings : Math.ceil(m.net / pitch - 1e-9),
      pack: T.pack ?? TILE_DEFAULTS.pack, estimated: !exact, pieces: exact ? laid.pieces : [],
    };
  }
  if (finish.kind === 'coat' && m.net > 0) {
    const C = finish.coat || COAT_DEFAULTS, over = 1 + (C.waste || 0) / 100;
    out.paint = { area: m.net, litres: m.net / 1e6 * C.coats / C.cover * over, primer: C.primer ? m.net / 1e6 / C.primerCover * over : 0 };
  }
  return out;
}

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** What of [0, height] the bands leave: [[from, to]…]. */
function leftOver(height, bands) {
  let free = [[0, height]];
  for (const [a, b] of bands) free = free.flatMap(([f, t]) => (b <= f || a >= t ? [[f, t]] : [[f, Math.min(a, t)], [Math.max(b, f), t]].filter(([x, y]) => y - x > 1e-9)));
  return free;
}
/** A stretch of wall between two heights: its measure by the rule, its outline and the openings' boxes inside it. */
function band(edge, from, to, rule) {
  const holes = [], ops = [];
  for (const o of edge.openings || []) {
    const a = Math.max(from, o.sill || 0), b = Math.min(to, (o.sill || 0) + o.height);
    const x0 = Math.max(0, o.offset), x1 = Math.min(edge.length, o.offset + o.width);
    if (b - a <= 1e-9 || x1 - x0 <= 1e-9) continue;
    ops.push({ id: o.id, area: (x1 - x0) * (b - a), box: rect(x0, a, x1, b) });
  }
  const m = wallSide({ length: edge.length, height: to - from, openings: ops.map((o) => ({ id: o.id, area: o.area })), ...(rule ? { rule } : {}) });
  for (const o of ops) if (!rule || deducts(o.area, rule)) holes.push(o.box);   // the openings the method deducts are the ones no tile is laid on
  return { m, outer: rect(0, from, edge.length, to), holes, openings: ops.map((o) => o.id) };
}

/** The turn under which two edges of an outline are taken as in line (a run of short chords on a curved wall is no corner). */
export const INLINE_TURN = 30;
/**
 * The skirting of a room as pieces: inside corners, outside corners, end caps, joiners and stock lengths. `edges` are the room's
 * edges in order round each ring ({ a, b, ring (0 = the outline, more = an island inside it), wall (null = a separator), length,
 * openings }): without the points a and b it answers null. A corner turns toward the room (inside) or away from it (outside); the
 * winding is taken from the ring's own area. A separator's ends give no corner. Two edges within INLINE_TURN degrees are in line.
 */
export function skirtingPieces(edges, { cw = 0, stock = 0, caps = 'door' } = {}) {
  const list = (edges || []).filter((e) => e && e.length > 0);
  if (!list.length || !list.every((e) => Array.isArray(e.a) && Array.isArray(e.b))) return null;
  const rings = new Map();
  for (const e of list) { const k = e.ring || 0; if (!rings.has(k)) rings.set(k, []); rings.get(k).push(e); }
  const eps = 1e-6;
  let inside = 0, outside = 0, capsN = 0;
  const runs = [];
  for (const [ring, es] of rings) {
    let area2 = 0;
    for (const e of es) area2 += e.a[0] * e.b[1] - e.b[0] * e.a[1];
    const wind = area2 >= 0 ? 1 : -1;
    // each edge's pieces of skirting: its length less the doors (and their casings)
    const segs = es.map((e) => {
      const cuts = [];
      let end = 0;
      for (const o of [...(e.openings || [])].filter((x) => x.door).sort((x, y) => x.offset - y.offset)) {
        const x0 = Math.max(cw ? end : 0, o.offset - cw), x1 = Math.min(e.length, o.offset + o.width + cw);
        if (cw) end = Math.max(end, x1);
        if (x1 > x0) cuts.push([x0, x1]);
      }
      const out = [];
      let at = 0;
      for (const [x0, x1] of cuts) { if (x0 - at > eps) out.push([at, x0]); at = Math.max(at, x1); }
      if (e.length - at > eps) out.push([at, e.length]);
      return out;
    });
    const n = es.length;
    const seq = [];   // every piece in order: { len, join (continues the piece before) }
    const turn = (i) => {
      const p = es[i], q = es[(i + 1) % n];
      const d1 = [p.b[0] - p.a[0], p.b[1] - p.a[1]], d2 = [q.b[0] - q.a[0], q.b[1] - q.a[1]];
      return Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
    };
    for (let i = 0; i < n; i++) {
      const prev = es[(i + n - 1) % n], mine = segs[i], before = segs[(i + n - 1) % n];
      const touchesStart = mine.length && mine[0][0] <= eps, prevTouchesEnd = before.length && before[before.length - 1][1] >= prev.length - eps;
      const t = n > 1 ? turn((i + n - 1) % n) : 0;
      const inline = Math.abs(t) < INLINE_TURN * Math.PI / 180;
      const real = es[i].wall !== null && prev.wall !== null && n > 1 && Math.hypot(prev.b[0] - es[i].a[0], prev.b[1] - es[i].a[1]) < 5;
      const joined = touchesStart && prevTouchesEnd && real && inline;
      if (touchesStart && prevTouchesEnd && real && !inline) {
        const sgn = Math.sign(t) * wind;
        if (ring === 0 ? sgn > 0 : sgn < 0) inside++; else outside++;
      }
      mine.forEach(([x0, x1], k) => {
        seq.push({ len: x1 - x0, join: k === 0 && joined });
        if (x0 > eps) capsN++;                       // the piece starts at a door
        if (x1 < es[i].length - eps) capsN++;        // the piece stops at a door
      });
    }
    // runs: a piece continues the one before when it is joined; the first of a ring that is all joined makes one run
    if (!seq.length) continue;
    let start = seq.findIndex((p) => !p.join);
    if (start < 0) { runs.push(seq.reduce((s, p) => s + p.len, 0)); continue; }
    let cur = 0;
    for (let k = 0; k < seq.length; k++) {
      const p = seq[(start + k) % seq.length];
      if (!p.join && k > 0) { runs.push(cur); cur = 0; }
      cur += p.len;
    }
    runs.push(cur);
  }
  const out = { inside, outside, caps: caps === 'none' ? 0 : capsN, joiners: null, lengths: null, runs: runs.length };
  if (stock > 0) {
    out.joiners = runs.reduce((s, r) => s + Math.max(0, Math.ceil(r / stock - 1e-9) - 1), 0);
    out.lengths = stockPieces(runs, stock);
  }
  return out;
}

export function roomFinishes(doc, rooms, { rules = {}, setOut = null } = {}) {
  const rows = [];
  const fin = (id) => finishById(doc, id);
  const push = (room, surface, finish, extra, s) => rows.push({ room: room.key, surface, wall: null, zone: null, finish, name: finish ? finish.name : '', from: null, to: null, length: null, openings: [], ...extra, ...s });
  for (const room of rooms || []) {
    const set = doc.rooms[room.key] || {};
    const zones = doc.zones.filter((z) => z.room === room.key);
    // ---- floor and ceiling: the room's own finish, less the typed zones
    for (const surface of ['floor', 'ceiling']) {
      const shape = room[surface], own = fin(set[surface]), zs = zones.filter((z) => z.surface === surface);
      if (!shape || (!own && !zs.length)) continue;
      const m = outlineArea(polyArea(shape.outer), (shape.holes || []).map(polyArea), surface === 'ceiling' ? (rules['finish.ceiling'] || null) : null);
      let taken = 0;
      for (const z of zs) {
        const a = Math.min(z.area, Math.max(0, m.net - taken));
        taken += a;
        push(room, surface, fin(z.finish), { zone: z.id, zoneName: z.name }, surfaceOf(fin(z.finish), measure(a, 0), { estimate: true, setOut }));
      }
      if (own) {
        const net = Math.max(0, m.net - taken);
        push(room, surface, own, {}, surfaceOf(own, taken > 0 ? { gross: m.gross, deductions: m.deductions + taken, net } : m, { outer: shape.outer, holes: shape.holes || [], estimate: taken > 0, setOut, pattern: surface === 'floor' ? set.pattern || null : null, floorStart: surface === 'floor' ? set.floorStart || null : null }));
      }
    }
    // ---- walls: each stretch, the zones' bands first, the room's wall finish on what they leave
    const own = fin(set.walls), wz = zones.filter((z) => z.surface === 'wall');
    const rule = rules['finish.wall'] || null;
    for (const edge of room.edges || []) {
      const H = edge.height > 0 ? Math.min(room.height, edge.height) : room.height;   // a wall lower than the room is finished to its own top
      if (!(edge.length > 0) || !(H > 0)) continue;
      const mine = wz.filter((z) => !z.walls || (edge.wall !== null && z.walls.includes(edge.wall)));
      const bands = [];
      for (const z of mine) {
        const from = Math.min(z.from, H), to = Math.min(z.to, H);
        for (const [a, b] of leftOver(to, [[0, from], ...bands]).filter(([x, y]) => y > from && x < to)) {
          const B = band(edge, a, b, rule), f = fin(z.finish);
          push(room, 'wall', f, { wall: edge.wall, zone: z.id, zoneName: z.name, from: a, to: b, length: edge.length, openings: B.openings }, surfaceOf(f, B.m, { outer: B.outer, holes: B.holes, setOut }));
          bands.push([a, b]);
        }
      }
      if (own) for (const [a, b] of leftOver(H, bands)) {
        const B = band(edge, a, b, rule);
        push(room, 'wall', own, { wall: edge.wall, from: a, to: b, length: edge.length, openings: B.openings }, surfaceOf(own, B.m, { outer: B.outer, holes: B.holes, setOut }));
      }
    }
    // ---- skirting: the wall length less the doors
    if (set.skirting) {
      const len = (room.edges || []).reduce((s, e) => s + e.length, 0);
      const cw = doc.casings ? doc.casings.width : 0;   // casings counted: the skirting stops at the casing, not at the opening
      const doors = (room.edges || []).flatMap((e) => {
        let end = 0;
        return (e.openings || []).filter((o) => o.door).sort((a, b) => (cw ? a.offset - b.offset : 0)).map((o) => {
          const x0 = Math.max(cw ? end : 0, o.offset - cw), x1 = Math.min(e.length, o.offset + o.width + cw);
          if (cw) end = Math.max(end, x1);   // two casings that meet take the length once
          return { id: o.id, w: Math.max(0, x1 - x0) };
        });
      });
      const m = measure(len, doors.map((d) => d.w));
      const pieces = (set.skirting.stock > 0 || set.skirting.caps) ? skirtingPieces(room.edges || [], { cw, stock: set.skirting.stock || 0, caps: set.skirting.caps || 'door' }) : null;
      push(room, 'skirting', null, { name: set.skirting.name, to: set.skirting.height, length: m.net, openings: doors.map((d) => d.id), ...(pieces ? { pieces } : {}) }, { gross: m.gross, deductions: m.deductions, net: m.net, tiles: null, substrate: null, volume: 0 });
    }
    // ---- wet room: waterproofing of the floor and the walls up to a height, and the band along the floor edge
    if (set.wet && room.floor) {
      const w = set.wet, H = w.height;
      const floor = Math.max(0, polyArea(room.floor.outer) - (room.floor.holes || []).reduce((s, h) => s + polyArea(h), 0));
      let wall = 0, edgeLen = 0, doorW = 0;
      for (const e of room.edges || []) {
        if (e.wall === null || !(e.length > 0)) continue;
        let w0 = e.length, dw = 0, win = 0;
        const doors = (e.openings || []).filter((o) => o.door).map((o) => [Math.max(0, o.offset), Math.min(e.length, o.offset + o.width)]).sort((x, y) => x[0] - y[0]);
        let end = 0;
        for (const [x0, x1] of doors) { const a = Math.max(x0, end); if (x1 > a) dw += x1 - a; end = Math.max(end, x1); }
        for (const o of e.openings || []) {
          if (o.door) continue;
          const x0 = Math.max(0, o.offset), x1 = Math.min(e.length, o.offset + o.width), y0 = Math.max(0, o.sill || 0), y1 = Math.min(H, (o.sill || 0) + o.height);
          if (x1 > x0 && y1 > y0) win += (x1 - x0) * (y1 - y0);
        }
        w0 -= dw; wall += Math.max(0, w0 * H - win); edgeLen += e.length; doorW += dw;
      }
      const corners = skirtingPieces(room.edges || [], { cw: 0, stock: 0, caps: 'none' });
      const inside = corners ? corners.inside : 0;
      const area = floor + wall, coats = w.coats || 1;
      const band = (edgeLen - doorW) + inside * H;
      push(room, 'waterproofing', null, { name: '', to: H, length: band, openings: [], wet: { height: H, floor, walls: wall, area, coats, cover: w.cover || null, litres: w.cover > 0 ? area / 1e6 * coats / w.cover : null, bandWidth: w.band || null, bandLength: band, inside } }, { gross: area, deductions: 0, net: area, tiles: null, substrate: null, volume: 0 });
    }
  }
  // ---- offcuts: one pool of leftovers per finish that asks for it
  const pools = new Map();
  for (const r of rows) {
    if (!r.finish?.tile?.offcuts || !r.tiles) continue;
    if (!pools.has(r.finish.id)) pools.set(r.finish.id, offcutPool(r.finish.tile));
    r.tiles.saved = pools.get(r.finish.id).take(r.materials?.pieces || []);
    r.tiles.order = tilesToOrder({ whole: r.tiles.whole, cut: r.tiles.cut - r.tiles.saved }, r.tiles.wastePct);
  }
  // ---- totals by finish
  const by = new Map();
  for (const r of rows) {
    if (!r.finish) continue;
    if (!by.has(r.finish.id)) by.set(r.finish.id, { finish: r.finish.id, name: r.finish.name, kind: r.finish.kind, parts: [], tiles: null, substrate: null, volume: 0, rows: 0 });
    const g = by.get(r.finish.id);
    g.parts.push(r); g.rows++; g.volume += r.volume;
    if (r.tiles) { g.tiles = g.tiles || { whole: 0, cut: 0, order: 0, estimated: false }; g.tiles.whole += r.tiles.whole; g.tiles.cut += r.tiles.cut; g.tiles.estimated = g.tiles.estimated || r.tiles.estimated; if (r.tiles.saved !== undefined) g.tiles.saved = (g.tiles.saved || 0) + r.tiles.saved; }
    if (r.substrate) { g.substrate = g.substrate || { name: r.substrate.name, volume: 0 }; g.substrate.volume += r.substrate.volume; }
  }
  const totals = [...by.values()].map((g) => {
    const m = addMeasures(g.parts);
    if (g.tiles) g.tiles.order = tilesToOrder({ whole: g.tiles.whole, cut: g.tiles.cut - (g.tiles.saved || 0) }, g.parts.find((p) => p.tiles)?.tiles.wastePct || 0);
    const { parts, ...rest } = g;
    const mat = sumMaterials(parts), paint = sumPaint(parts, finishById(doc, g.finish));
    if (mat) rest.materials = mat;
    if (paint) rest.paint = paint;
    return { ...rest, gross: m.gross, deductions: m.deductions, net: m.net };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { rows, totals };
}

/** The tile materials of some rows added up (grout null when a row has no tile thickness to work it from). */
export function sumMaterials(rows) {
  const list = rows.map((r) => r.materials).filter(Boolean);
  if (!list.length) return null;
  const add = (k) => (list.some((x) => x[k] === null) ? null : list.reduce((s, x) => s + x[k], 0));
  const spacers = add('spacers');
  return { jointLength: add('jointLength'), grout: add('grout'), groutKg: add('groutKg'), adhesive: add('adhesive'), spacers, pack: list[0].pack, packs: Math.ceil(spacers / list[0].pack), estimated: list.some((x) => x.estimated) };
}
/** The paint of some rows of ONE finish added up, with the cans that cover the sum. */
export function sumPaint(rows, finish) {
  const list = rows.map((r) => r.paint).filter(Boolean);
  if (!list.length) return null;
  const add = (k) => list.reduce((s, x) => s + x[k], 0);
  const sizes = (finish?.coat || COAT_DEFAULTS).cans, litres = add('litres'), primer = add('primer');
  return { area: add('area'), litres, primer, cans: fewestCans(litres, sizes), primerCans: fewestCans(primer, sizes) };
}
