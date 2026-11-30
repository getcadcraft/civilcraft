/* SPDX-License-Identifier: Apache-2.0 */
/**
 * edit.js — the editable layout document of the Chip design add-on's Draw tab (0.12 EC.15). DOM-free.
 *
 * The readers' layout model (lib/chip/fmt/layout.js) keeps a million shapes in typed arrays and is made for reading and viewing. Drawing by hand
 * needs shapes that can be picked, moved, reshaped and removed, with undo, so this is a second, small model for the cells a person draws:
 *
 *   doc   = { format: 'cadcraft-layout-doc', version: 1, name, dbPerUm, tech, cells: { name: cell }, order: [names], next }
 *   cell  = { name, shapes: [shape], refs: [ref], labels: [label], device? }        coordinates: integer database units (1 nm by default)
 *   shape = { id, kind: 'rect', l, d, box: [x0, y0, x1, y1] } | { id, kind: 'poly', l, d, xy: [x, y, …] } | { id, kind: 'path', l, d, xy, width, ends: 'square' | 'flush' }
 *   ref   = { id, cell, x, y, angle: 0 | 90 | 180 | 270, flip, nx, ny, dx, dy }       an instance, or an array of nx × ny at pitch dx, dy
 *   label = { id, l, d, x, y, text }
 *   device (set by the generators, gen.js) = { kind, type, model, params, pins: [{ name, layer, box }] }
 *
 * Every change goes through one door, change(doc, [cells], fn), which keeps the cells as they were for undo (history is per document, 200 steps).
 * fromLib / toLib exchange the document with the readers' model, so GDSII and OASIS files are read and written by the writers that exist.
 * flatten(doc, cell) gives the shapes of a cell and everything placed in it as rectangles per layer (for the checks and the device netlist).
 */
import { newLib, newCell, POLY, PATH, BOX, expandShapeReps, refMatrix, mul, IDENT, apply } from '../fmt/layout.js';
import { msg } from '../messages.js';

export const DOC_FORMAT = 'cadcraft-layout-doc', DOC_VERSION = 1, HISTORY = 200;
const NAME = /^[A-Za-z_$][\w$.-]{0,119}$/;
const clone = (v) => JSON.parse(JSON.stringify(v));
const int = (v) => { const n = Math.round(Number(v)); if (!Number.isFinite(n)) throw new Error(msg('chip.say.draw.edit.not_a_number')); return n; };

export function newDoc(name = 'layout', { dbPerUm = 1000, tech = '' } = {}) {
  const doc = { format: DOC_FORMAT, version: DOC_VERSION, name, dbPerUm, tech, cells: {}, order: [], next: 1 };
  Object.defineProperty(doc, 'history', { value: { undo: [], redo: [] }, enumerable: false });
  return doc;
}
const emptyCell = (name) => ({ name, shapes: [], refs: [], labels: [] });
const need = (doc, name) => { const c = doc.cells[name]; if (!c) throw new Error(msg('chip.say.draw.edit.no_cell_named', { name })); return c; };

// ---------------------------------------------------------------- undo
/** Run fn on the document, keeping the named cells (and the cell list) as they were. Returns what fn returns. */
export function change(doc, cells, fn) {
  const before = { order: doc.order.slice(), next: doc.next, cells: Object.fromEntries(cells.map((n) => [n, doc.cells[n] ? JSON.stringify(doc.cells[n]) : null])) };
  let out;
  try { out = fn(); } catch (e) { restore(doc, before); throw e; }
  doc.history.undo.push(before); if (doc.history.undo.length > HISTORY) doc.history.undo.shift();
  doc.history.redo.length = 0;
  return out;
}
function restore(doc, snap) {
  const now = { order: doc.order.slice(), next: doc.next, cells: Object.fromEntries(Object.keys(snap.cells).map((n) => [n, doc.cells[n] ? JSON.stringify(doc.cells[n]) : null])) };
  for (const [n, s] of Object.entries(snap.cells)) { if (s === null) delete doc.cells[n]; else doc.cells[n] = JSON.parse(s); }
  doc.order = snap.order.slice();
  return now;   // doc.next is never wound back, so an id is not used twice
}
export const canUndo = (doc) => doc.history.undo.length > 0;
export const canRedo = (doc) => doc.history.redo.length > 0;
export function undo(doc) { const s = doc.history.undo.pop(); if (!s) return false; doc.history.redo.push(restore(doc, s)); return true; }
export function redo(doc) { const s = doc.history.redo.pop(); if (!s) return false; doc.history.undo.push(restore(doc, s)); return true; }

// ---------------------------------------------------------------- cells
export function addCell(doc, name, device = null) {
  if (!NAME.test(name)) throw new Error(msg('chip.say.draw.edit.a_cell_name_starts_with_a'));
  if (doc.cells[name]) throw new Error(msg('chip.say.draw.edit.a_cell_named_exists', { name }));
  return change(doc, [name], () => { const c = emptyCell(name); if (device) c.device = clone(device); doc.cells[name] = c; doc.order.push(name); return c; });
}
export function removeCell(doc, name) {
  need(doc, name);
  const users = doc.order.filter((n) => doc.cells[n].refs.some((r) => r.cell === name));
  if (users.length) throw new Error(msg('chip.say.draw.edit.cell_is_placed_in', { name, list: users.join(', ') }));
  return change(doc, [name], () => { delete doc.cells[name]; doc.order = doc.order.filter((n) => n !== name); });
}
export function renameCell(doc, from, to) {
  need(doc, from);
  if (!NAME.test(to) || doc.cells[to]) throw new Error(msg('chip.say.draw.edit.that_name_cannot_be_used'));
  return change(doc, doc.order.slice().concat(to), () => {
    const c = doc.cells[from]; delete doc.cells[from]; c.name = to; doc.cells[to] = c; doc.order = doc.order.map((n) => (n === from ? to : n));
    for (const n of doc.order) for (const r of doc.cells[n].refs) if (r.cell === from) r.cell = to;
  });
}
/** A unique cell name from a stem: nmos, nmos_2, … */
export function freeName(doc, stem) { let n = stem, i = 1; while (doc.cells[n]) n = stem + '_' + (++i); return n; }

// ---------------------------------------------------------------- shapes, instances, labels
const flat = (pts) => { const xy = Array.from(pts, int); if (xy.length % 2) throw new Error(msg('chip.say.draw.edit.odd_number_of_coordinates')); return xy; };
export function addRect(doc, cell, l, d, x0, y0, x1, y1) {
  const b = [Math.min(int(x0), int(x1)), Math.min(int(y0), int(y1)), Math.max(int(x0), int(x1)), Math.max(int(y0), int(y1))];
  if (b[0] === b[2] || b[1] === b[3]) throw new Error(msg('chip.say.draw.edit.a_rectangle_needs_a_width_and'));
  return change(doc, [cell], () => { const s = { id: doc.next++, kind: 'rect', l: int(l), d: int(d), box: b }; need(doc, cell).shapes.push(s); return s.id; });
}
export function addPoly(doc, cell, l, d, pts) {
  const xy = dropRepeats(flat(pts)); if (xy.length < 6) throw new Error(msg('chip.say.draw.edit.a_polygon_needs_three_points'));
  return change(doc, [cell], () => { const s = { id: doc.next++, kind: 'poly', l: int(l), d: int(d), xy }; need(doc, cell).shapes.push(s); return s.id; });
}
export function addPath(doc, cell, l, d, pts, width, ends = 'square') {
  const xy = dropRepeats(flat(pts), false), w = int(width); if (xy.length < 4) throw new Error(msg('chip.say.draw.edit.a_path_needs_two_points')); if (w <= 0) throw new Error(msg('chip.say.draw.edit.a_path_needs_a_width'));
  return change(doc, [cell], () => { const s = { id: doc.next++, kind: 'path', l: int(l), d: int(d), xy, width: w, ends: ends === 'flush' ? 'flush' : 'square' }; need(doc, cell).shapes.push(s); return s.id; });
}
function dropRepeats(xy, closed = true) {
  const o = [];
  for (let i = 0; i < xy.length; i += 2) if (!o.length || o[o.length - 2] !== xy[i] || o[o.length - 1] !== xy[i + 1]) o.push(xy[i], xy[i + 1]);
  if (closed && o.length >= 4 && o[0] === o[o.length - 2] && o[1] === o[o.length - 1]) o.length -= 2;
  return o;
}
export function addLabel(doc, cell, l, d, x, y, text) {
  const t = String(text).trim(); if (!t) throw new Error(msg('chip.say.draw.edit.a_label_needs_text'));
  return change(doc, [cell], () => { const s = { id: doc.next++, l: int(l), d: int(d), x: int(x), y: int(y), text: t.slice(0, 200) }; need(doc, cell).labels.push(s); return s.id; });
}
/** Place a cell: one instance, or an array of nx × ny at pitch dx, dy (in the parent's axes). */
export function addRef(doc, cell, { cell: target, x = 0, y = 0, angle = 0, flip = false, nx = 1, ny = 1, dx = 0, dy = 0 } = {}) {
  need(doc, target);
  if (target === cell || reaches(doc, target, cell)) throw new Error(msg('chip.say.draw.edit.a_cell_cannot_hold_itself'));
  const a = ((int(angle) % 360) + 360) % 360; if (a % 90) throw new Error(msg('chip.say.draw.edit.instances_turn_by_quarter_turns'));
  const cx = Math.max(1, int(nx)), cy = Math.max(1, int(ny));
  if (cx * cy > 1e6) throw new Error(msg('chip.say.draw.edit.an_array_of_more_than_a'));
  if ((cx > 1 && !int(dx)) || (cy > 1 && !int(dy))) throw new Error(msg('chip.say.draw.edit.an_array_needs_a_pitch'));
  return change(doc, [cell], () => { const r = { id: doc.next++, cell: target, x: int(x), y: int(y), angle: a, flip: !!flip, nx: cx, ny: cy, dx: int(dx), dy: int(dy) }; need(doc, cell).refs.push(r); return r.id; });
}
function reaches(doc, from, to, seen = new Set()) { if (from === to) return true; if (seen.has(from)) return false; seen.add(from); return (doc.cells[from]?.refs || []).some((r) => reaches(doc, r.cell, to, seen)); }

export function find(doc, cell, id) { const c = need(doc, cell); for (const k of ['shapes', 'refs', 'labels']) { const it = c[k].find((s) => s.id === id); if (it) return { list: k, item: it }; } return null; }
export function remove(doc, cell, ids) {
  const set = new Set(ids);
  return change(doc, [cell], () => { const c = need(doc, cell); let n = 0; for (const k of ['shapes', 'refs', 'labels']) { const keep = c[k].filter((s) => !set.has(s.id)); n += c[k].length - keep.length; c[k] = keep; } return n; });
}
export function move(doc, cell, ids, dx, dy) {
  const set = new Set(ids), ax = int(dx), ay = int(dy);
  return change(doc, [cell], () => { const c = need(doc, cell); let n = 0;
    for (const s of c.shapes) if (set.has(s.id)) { n++; if (s.kind === 'rect') s.box = [s.box[0] + ax, s.box[1] + ay, s.box[2] + ax, s.box[3] + ay]; else for (let i = 0; i < s.xy.length; i += 2) { s.xy[i] += ax; s.xy[i + 1] += ay; } }
    for (const r of [...c.refs, ...c.labels]) if (set.has(r.id)) { n++; r.x += ax; r.y += ay; }
    return n; });
}
/** Change a shape: its layer, a rectangle's box, a polygon's or path's points, a path's width; an instance's place, turn or array; a label's text. */
export function setItem(doc, cell, id, patch) {
  return change(doc, [cell], () => {
    const f = find(doc, cell, id); if (!f) throw new Error(msg('chip.say.draw.edit.nothing_with_that_id')); const s = f.item;
    if (f.list === 'shapes') {
      if (patch.l !== undefined) s.l = int(patch.l); if (patch.d !== undefined) s.d = int(patch.d);
      if (s.kind === 'rect' && patch.box) { const b = patch.box.map(int); s.box = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])]; if (s.box[0] === s.box[2] || s.box[1] === s.box[3]) throw new Error(msg('chip.say.draw.edit.a_rectangle_needs_a_width_and')); }
      if (s.kind !== 'rect' && patch.xy) { const xy = dropRepeats(flat(patch.xy), s.kind === 'poly'); if (xy.length < (s.kind === 'poly' ? 6 : 4)) throw new Error(msg('chip.say.draw.edit.too_few_points')); s.xy = xy; }
      if (s.kind === 'path' && patch.width !== undefined) { if (int(patch.width) <= 0) throw new Error(msg('chip.say.draw.edit.a_path_needs_a_width')); s.width = int(patch.width); }
      if (s.kind === 'path' && patch.ends) s.ends = patch.ends === 'flush' ? 'flush' : 'square';
    } else if (f.list === 'refs') {
      for (const k of ['x', 'y', 'dx', 'dy']) if (patch[k] !== undefined) s[k] = int(patch[k]);
      for (const k of ['nx', 'ny']) if (patch[k] !== undefined) s[k] = Math.max(1, int(patch[k]));
      if (patch.angle !== undefined) { const a = ((int(patch.angle) % 360) + 360) % 360; if (a % 90) throw new Error(msg('chip.say.draw.edit.instances_turn_by_quarter_turns')); s.angle = a; }
      if (patch.flip !== undefined) s.flip = !!patch.flip;
      if ((s.nx > 1 && !s.dx) || (s.ny > 1 && !s.dy)) throw new Error(msg('chip.say.draw.edit.an_array_needs_a_pitch'));
    } else { for (const k of ['x', 'y', 'l', 'd']) if (patch[k] !== undefined) s[k] = int(patch[k]); if (patch.text !== undefined) { const t = String(patch.text).trim(); if (!t) throw new Error(msg('chip.say.draw.edit.a_label_needs_text')); s.text = t; } }
    return s;
  });
}
/** Move one edge of a rectangle (side: 0 left, 1 bottom, 2 right, 3 top) or one point of a polygon or path. */
export function stretch(doc, cell, id, part, dx, dy) {
  const f = find(doc, cell, id); if (!f || f.list !== 'shapes') throw new Error(msg('chip.say.draw.edit.not_a_shape'));
  const s = f.item;
  if (s.kind === 'rect') { const b = s.box.slice(); b[part] += part % 2 ? int(dy) : int(dx); return setItem(doc, cell, id, { box: b }); }
  const xy = s.xy.slice(); if (part * 2 + 1 >= xy.length) throw new Error(msg('chip.say.draw.edit.no_such_point')); xy[part * 2] += int(dx); xy[part * 2 + 1] += int(dy);
  return setItem(doc, cell, id, { xy });
}

// ---------------------------------------------------------------- geometry of one item
export function shapeBox(s) {
  if (s.kind === 'rect') return s.box.slice();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.xy.length; i += 2) { x0 = Math.min(x0, s.xy[i]); x1 = Math.max(x1, s.xy[i]); y0 = Math.min(y0, s.xy[i + 1]); y1 = Math.max(y1, s.xy[i + 1]); }
  const hw = s.kind === 'path' ? Math.ceil(s.width / 2) : 0;
  return [x0 - hw, y0 - hw, x1 + hw, y1 + hw];
}
/** Rectangles of a shape whose edges all run along the axes; null when an edge is at an angle. */
export function shapeRects(s) {
  if (s.kind === 'rect') return [s.box.slice()];
  if (s.kind === 'poly') return polyRects(s.xy);
  const out = [], hw = s.width / 2, n = s.xy.length / 2;
  for (let i = 0; i + 1 < n; i++) {
    const ax = s.xy[2 * i], ay = s.xy[2 * i + 1], bx = s.xy[2 * i + 2], by = s.xy[2 * i + 3];
    if (ax !== bx && ay !== by) return null;
    const ea = i > 0 || s.ends === 'square' ? hw : 0, eb = i + 2 < n || s.ends === 'square' ? hw : 0;   // a bend is filled by both pieces
    if (ay === by) { const lo = Math.min(ax, bx), hi = Math.max(ax, bx), el = ax < bx ? ea : eb, er = ax < bx ? eb : ea; out.push([lo - el, ay - hw, hi + er, ay + hw]); }
    else { const lo = Math.min(ay, by), hi = Math.max(ay, by), el = ay < by ? ea : eb, er = ay < by ? eb : ea; out.push([ax - hw, lo - el, ax + hw, hi + er]); }
  }
  return out.map((r) => r.map(Math.round));
}
/** A polygon with edges along the axes cut into rectangles, slab by slab (even-odd). null for any other polygon. */
export function polyRects(xy) {
  const n = xy.length / 2, vert = [], ys = new Set();
  for (let i = 0; i < n; i++) {
    const ax = xy[2 * i], ay = xy[2 * i + 1], bx = xy[2 * ((i + 1) % n)], by = xy[2 * ((i + 1) % n) + 1];
    if (ax !== bx && ay !== by) return null;
    ys.add(ay); if (ax === bx && ay !== by) vert.push([ax, Math.min(ay, by), Math.max(ay, by)]);
  }
  const Y = [...ys].sort((a, b) => a - b), out = [];
  for (let k = 0; k + 1 < Y.length; k++) {
    const ya = Y[k], yb = Y[k + 1], xs = vert.filter((e) => e[1] <= ya && e[2] >= yb).map((e) => e[0]).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i] < xs[i + 1]) {
      const last = out.find((r) => r[3] === ya && r[0] === xs[i] && r[2] === xs[i + 1]);
      if (last) last[3] = yb; else out.push([xs[i], ya, xs[i + 1], yb]);
    }
  }
  return out;
}
/** The outline of a shape as points (for drawing and picking). */
export function shapeOutline(s) {
  if (s.kind === 'rect') { const b = s.box; return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; }
  const p = []; for (let i = 0; i < s.xy.length; i += 2) p.push([s.xy[i], s.xy[i + 1]]);
  return p;
}
const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const segDist = (ax, ay, bx, by, x, y) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };

export function refMatrixOf(r, i = 0, j = 0) { return refMatrix({ x: r.x, y: r.y, flip: r.flip, angle: r.angle, mag: 1 }, i * r.dx, j * r.dy); }
const throughBox = (M, b) => { const p = [apply(M, b[0], b[1]), apply(M, b[2], b[3])].map((q) => q.map(Math.round)); return [Math.min(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][0], p[1][0]), Math.max(p[0][1], p[1][1])]; };
const union = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

/** The box of everything in a cell (its own shapes and what is placed in it); null for an empty cell. */
export function cellBox(doc, name, seen = new Set()) {
  const c = doc.cells[name]; if (!c || seen.has(name)) return null;
  seen.add(name);
  let b = null;
  for (const s of c.shapes) b = union(b, shapeBox(s));
  for (const t of c.labels) b = union(b, [t.x, t.y, t.x, t.y]);
  for (const r of c.refs) { const inner = cellBox(doc, r.cell, seen); if (!inner) continue; for (const [i, j] of [[0, 0], [r.nx - 1, r.ny - 1]]) b = union(b, throughBox(refMatrixOf(r, i, j), inner)); }
  seen.delete(name);
  return b;
}
export function refBox(doc, r) { const inner = cellBox(doc, r.cell); if (!inner) return [r.x, r.y, r.x, r.y]; return union(throughBox(refMatrixOf(r, 0, 0), inner), throughBox(refMatrixOf(r, r.nx - 1, r.ny - 1), inner)); }

/** What is under a point: ids, the smallest thing first (so a contact inside a plate is picked before the plate). */
export function hit(doc, cell, x, y, tol = 0) {
  const c = need(doc, cell), out = [];
  for (const s of c.shapes) {
    const b = shapeBox(s); if (x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) continue;
    let on = true;
    if (s.kind === 'poly') on = inPoly(shapeOutline(s), x, y);
    else if (s.kind === 'path') { on = false; for (let i = 0; i + 3 < s.xy.length; i += 2) if (segDist(s.xy[i], s.xy[i + 1], s.xy[i + 2], s.xy[i + 3], x, y) <= s.width / 2 + tol) { on = true; break; } }
    if (on) out.push({ id: s.id, list: 'shapes', area: (b[2] - b[0]) * (b[3] - b[1]) });
  }
  for (const r of c.refs) { const b = refBox(doc, r); if (x >= b[0] - tol && x <= b[2] + tol && y >= b[1] - tol && y <= b[3] + tol) out.push({ id: r.id, list: 'refs', area: (b[2] - b[0]) * (b[3] - b[1]) + 1 }); }
  for (const t of c.labels) if (Math.abs(x - t.x) <= Math.max(tol, 1) * 3 && Math.abs(y - t.y) <= Math.max(tol, 1) * 3) out.push({ id: t.id, list: 'labels', area: 0 });
  return out.sort((a, b) => a.area - b.area);
}
/** Ids of everything whose box lies inside a box. */
export function inBox(doc, cell, box) {
  const c = need(doc, cell), inside = (b) => b[0] >= box[0] && b[1] >= box[1] && b[2] <= box[2] && b[3] <= box[3];
  return [...c.shapes.filter((s) => inside(shapeBox(s))), ...c.refs.filter((r) => inside(refBox(doc, r))), ...c.labels.filter((t) => inside([t.x, t.y, t.x, t.y]))].map((s) => s.id);
}

// ---------------------------------------------------------------- flatten (for the checks and the netlist)
/**
 * Everything in a cell, through its instances, in the cell's own coordinates:
 *   { rects: Map('l/d' → [[x0, y0, x1, y1, shapeNo]]), angled: n, labels: [{ l, d, x, y, text }], devices: [{ path, cell, device, m }], count }
 * shapeNo numbers the drawn shapes (a polygon's rectangles share one number). Shapes with an edge at an angle are counted, not returned.
 */
export function flatten(doc, name, { max = 400000 } = {}) {
  const rects = new Map(), labels = [], devices = [];
  let angled = 0, count = 0, shapeNo = 0, cut = false;
  const put = (key, b, no) => { let a = rects.get(key); if (!a) rects.set(key, (a = [])); a.push([b[0], b[1], b[2], b[3], no]); count++; };
  const walk = (cn, M, path, depth) => {
    const c = doc.cells[cn]; if (!c || depth > 40) return;
    const plain = M[0] === 1 && M[1] === 0 && M[2] === 0 && M[3] === 1;
    for (const s of c.shapes) {
      if (count >= max) { cut = true; return; }
      const rs = shapeRects(s); if (!rs) { angled++; continue; }
      const no = shapeNo++, key = s.l + '/' + s.d;
      for (const r of rs) put(key, plain ? [r[0] + M[4], r[1] + M[5], r[2] + M[4], r[3] + M[5]] : throughBox(M, r), no);
    }
    for (const t of c.labels) { const q = apply(M, t.x, t.y); labels.push({ l: t.l, d: t.d, x: Math.round(q[0]), y: Math.round(q[1]), text: t.text, path }); }
    for (const r of c.refs) for (let j = 0; j < r.ny; j++) for (let i = 0; i < r.nx; i++) {
      const m = mul(M, refMatrixOf(r, i, j)), p = path + (path ? '/' : '') + 'x' + r.id + (r.nx * r.ny > 1 ? '_' + i + '_' + j : '');
      const child = doc.cells[r.cell];
      if (child && child.device) devices.push({ path: p, cell: r.cell, device: child.device, m });
      walk(r.cell, m, p, depth + 1);
    }
  };
  const top = doc.cells[name];
  if (top && top.device) devices.push({ path: '', cell: name, device: top.device, m: IDENT });
  walk(name, IDENT, '', 0);
  return { rects, labels, devices, angled, count, cut };
}
export { throughBox };

// ---------------------------------------------------------------- the readers' model, and our own file
/** A layout read from GDSII or OASIS as an editable document. Returns { doc, notes: [text] }. */
export function fromLib(lib, { name = lib.name || 'layout' } = {}) {
  const src = expandShapeReps(lib), dbPerUm = Math.round(1e-6 / (lib.metersPerDb || 1e-9)) || 1000, doc = newDoc(name, { dbPerUm }), notes = [];
  for (const n of src.order) {
    const c = src.cells[n], S = c.shapes, cell = emptyCell(n);
    for (let i = 0; i < S.n; i++) {
      const xy = Array.from(S.coords(i)), l = S.layer[i], d = S.dt[i];
      if (S.kind[i] === PATH) { const e = S.ext.get(i) || {}; cell.shapes.push({ id: doc.next++, kind: 'path', l, d, xy, width: Math.abs(S.width[i]), ends: e.pathtype === 2 || e.pathtype === 1 ? 'square' : 'flush' }); if (e.pathtype === 4) notes.push(msg('chip.say.draw.edit.a_path_with_its_own_end', { n })); continue; }
      const p = dropRepeats(xy);
      const isRect = p.length === 8 && ((p[0] === p[2] && p[3] === p[5] && p[4] === p[6] && p[7] === p[1]) || (p[1] === p[3] && p[2] === p[4] && p[5] === p[7] && p[6] === p[0]));
      if (isRect) cell.shapes.push({ id: doc.next++, kind: 'rect', l, d, box: [Math.min(p[0], p[4]), Math.min(p[1], p[5]), Math.max(p[0], p[4]), Math.max(p[1], p[5])] });
      else if (p.length >= 6) cell.shapes.push({ id: doc.next++, kind: 'poly', l, d, xy: p });
    }
    for (const t of c.texts) cell.labels.push({ id: doc.next++, l: t.layer, d: t.texttype || 0, x: t.x, y: t.y, text: String(t.text) });
    for (const r of c.refs) {
      if ((r.mag ?? 1) !== 1) notes.push(msg('chip.say.draw.edit.an_instance_of_is_magnified_read', { n, cell: r.cell }));
      const base = { cell: r.cell, x: r.x, y: r.y, angle: ((Math.round(r.angle || 0) % 360) + 360) % 360, flip: !!r.flip };
      if ((r.angle || 0) % 90) notes.push(msg('chip.say.draw.edit.an_instance_of_is_turned_by', { n, cell: r.cell, angle: r.angle, value: Math.round(r.angle / 90) * 90 % 360 })), base.angle = ((Math.round(r.angle / 90) * 90 % 360) + 360) % 360;
      const rep = r.rep;
      if (!rep) cell.refs.push({ id: doc.next++, ...base, nx: 1, ny: 1, dx: 0, dy: 0 });
      else if (rep.kind === 'lattice' && rep.ax[1] === 0 && rep.ay[0] === 0) cell.refs.push({ id: doc.next++, ...base, nx: rep.nx, ny: rep.ny, dx: rep.ax[0], dy: rep.ay[1] });
      else { const offs = rep.kind === 'lattice' ? Array.from({ length: rep.nx * rep.ny }, (_, k) => [(k % rep.nx) * rep.ax[0] + Math.floor(k / rep.nx) * rep.ay[0], (k % rep.nx) * rep.ax[1] + Math.floor(k / rep.nx) * rep.ay[1]]) : Array.from({ length: rep.d.length / 2 }, (_, k) => [rep.d[2 * k], rep.d[2 * k + 1]]); for (const [ox, oy] of offs) cell.refs.push({ id: doc.next++, ...base, x: r.x + ox, y: r.y + oy, nx: 1, ny: 1, dx: 0, dy: 0 }); }
    }
    doc.cells[n] = cell; doc.order.push(n);
  }
  return { doc, notes: [...new Set(notes)] };
}

/** The document as the readers' model, for writeGds / writeOasis. Device notes are not part of those formats (they stay in our own file). */
export function toLib(doc) {
  const lib = newLib(doc.name || 'layout', { userPerDb: 1 / doc.dbPerUm, metersPerDb: 1e-6 / doc.dbPerUm });
  for (const n of doc.order) {
    const c = doc.cells[n], cell = newCell(lib, n), S = cell.shapes;
    for (const s of c.shapes) {
      if (s.kind === 'rect') { const b = s.box; S.add(POLY, s.l, s.d, [b[0], b[1], b[2], b[1], b[2], b[3], b[0], b[3]]); }
      else if (s.kind === 'poly') S.add(POLY, s.l, s.d, s.xy);
      else { const i = S.add(PATH, s.l, s.d, s.xy, s.width); S.ext.set(i, { pathtype: s.ends === 'square' ? 2 : 0 }); }
    }
    S.trim();
    for (const t of c.labels) cell.texts.push({ text: t.text, layer: t.l, texttype: t.d, x: t.x, y: t.y });
    for (const r of c.refs) { const o = { cell: r.cell, x: r.x, y: r.y, flip: r.flip, angle: r.angle, mag: 1 }; if (r.nx * r.ny > 1) o.rep = { kind: 'lattice', nx: r.nx, ny: r.ny, ax: [r.dx, 0], ay: [0, r.dy] }; cell.refs.push(o); }
  }
  return lib;
}

export const writeDoc = (doc) => JSON.stringify(doc, null, 1) + '\n';
export function readDoc(text) {
  let j; try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { doc: null, problems: [msg('chip.say.draw.edit.the_layout_file_is_not_valid', { message: e.message })] }; }
  if (!j || j.format !== DOC_FORMAT || typeof j.cells !== 'object') return { doc: null, problems: [msg('chip.say.draw.edit.not_a_cadcraft_layout_document')] };
  const doc = newDoc(String(j.name || 'layout'), { dbPerUm: Number(j.dbPerUm) > 0 ? Number(j.dbPerUm) : 1000, tech: String(j.tech || '') }), problems = [];
  let top = 0;
  for (const n of Array.isArray(j.order) ? j.order : Object.keys(j.cells)) {
    const c = j.cells[n]; if (!c || !NAME.test(n)) { problems.push(msg('chip.say.draw.edit.cell_was_left_out', { n })); continue; }
    const cell = emptyCell(n);
    try {
      for (const s of c.shapes || []) {
        const b = { id: int(s.id), kind: s.kind, l: int(s.l), d: int(s.d) };
        if (s.kind === 'rect') cell.shapes.push({ ...b, box: s.box.map(int) });
        else if (s.kind === 'poly') cell.shapes.push({ ...b, xy: flat(s.xy) });
        else if (s.kind === 'path') cell.shapes.push({ ...b, xy: flat(s.xy), width: int(s.width), ends: s.ends === 'flush' ? 'flush' : 'square' });
        top = Math.max(top, b.id);
      }
      for (const r of c.refs || []) { cell.refs.push({ id: int(r.id), cell: String(r.cell), x: int(r.x), y: int(r.y), angle: int(r.angle || 0), flip: !!r.flip, nx: Math.max(1, int(r.nx || 1)), ny: Math.max(1, int(r.ny || 1)), dx: int(r.dx || 0), dy: int(r.dy || 0) }); top = Math.max(top, int(r.id)); }
      for (const t of c.labels || []) { cell.labels.push({ id: int(t.id), l: int(t.l), d: int(t.d), x: int(t.x), y: int(t.y), text: String(t.text) }); top = Math.max(top, int(t.id)); }
      if (c.device && typeof c.device === 'object') cell.device = clone(c.device);
    } catch (e) { problems.push(msg('chip.say.draw.edit.cell_has_a_shape_that_cannot', { n, message: e.message })); continue; }
    doc.cells[n] = cell; doc.order.push(n);
  }
  for (const n of doc.order) doc.cells[n].refs = doc.cells[n].refs.filter((r) => { if (doc.cells[r.cell]) return true; problems.push(msg('chip.say.draw.edit.cell_places_which_is_not_in', { n, cell: r.cell })); return false; });
  doc.next = Math.max(top + 1, int(j.next || 1));
  return { doc, problems };
}
