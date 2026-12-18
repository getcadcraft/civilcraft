/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cc-board (0.8 XE.11): the board model. Units millimetres, y up, angles degrees counter-clockwise. A board has parts (footprint pads in local
 * coordinates, a side and a rotation), tracks, vias and zones, all carrying net names. Untrusted input goes through readBoard().
 */
import { rectPoly, rotPt, bbox, flattenPath, outlinePathOf } from './geom.js';
import { msg as say } from './messages.js';
export const FORMAT = 'cc-board', VERSION = 1;
export const problem = (id, message, extra = {}) => ({ id: 'pcb:' + id, message, source: { kind: 'engine', engine: 'pcb' }, ...extra, severity: extra.severity || 'error' });

export const copperNames = (n) => (n <= 1 ? ['F.Cu'] : ['F.Cu', ...Array.from({ length: n - 2 }, (_, i) => 'In' + (i + 1) + '.Cu'), 'B.Cu']);
/** Example fabrication capabilities. They are EXAMPLES: set them from your board house's published capability sheet. */
export const EXAMPLE_RULES = { clearance: 0.2, trackWidth: 0.25, minTrackWidth: 0.15, viaDrill: 0.3, viaDia: 0.6, minDrill: 0.2, minAnnular: 0.13, holeToHole: 0.25, edgeClearance: 0.3, maskMargin: 0.05, courtyardMargin: 0.25 };

export class Board {
  constructor({ name = 'board', outline = [[0, 0], [50, 0], [50, 40], [0, 40]], copper = 2, rules = {}, thickness = 1.6 } = {}) {
    this.name = name; this.outline = outline.map((p) => [+p[0], +p[1]]); this.copper = copper; this.layers = copperNames(copper); this.thickness = thickness;
    this.rules = { ...EXAMPLE_RULES, ...rules }; this.parts = []; this.tracks = []; this.vias = []; this.zones = []; this.nets = new Set(); this.holes = []; this.keepouts = []; this.cutouts = [];
  }
  part(ref) { return this.parts.find((p) => p.ref === ref) || null; }
  /** Set the outline from vertices [x, y, bulge]: `outline` is the polygon every check reads, `outlinePath` keeps the true arcs for the fabrication files. */
  setOutlinePath(path) { const p = path.map((v) => [+v[0], +v[1], +v[2] || 0]); this.outline = flattenPath(p); this.outlinePath = p.some((v) => v[2]) ? p : null; }
  /** Add a part from a footprint (see footlib.js). padNets: {padNumber: netName}. */
  addPart(ref, fp, { x = 0, y = 0, rot = 0, side = 'top', value = '', padNets = {}, locked = false, part = '', height = 0, kind = '' } = {}) {
    if (this.part(ref)) throw new Error(say('boardlink.m.board.duplicate_reference', { ref }));
    const p = { ref, footprint: fp.name, value, part, x, y, rot, side, locked, height: height > 0 ? +height : 0, pads: fp.pads.map((q) => ({ ...q })), courtyard: fp.courtyard.slice(), silk: (fp.silk || []).map((l) => l.map((q) => q.slice())), padNets: { ...padNets } };
    if (kind) p.kind = String(kind).slice(0, 32);   // the circuit part type (R, NPN …) when the board came from a circuit: the 3-D view reads its colour and height from it
    for (const n of Object.values(padNets)) if (n) this.nets.add(n);
    this.parts.push(p); return p;
  }
  setNet(ref, pad, net) { const p = this.part(ref); if (!p) throw new Error(say('boardlink.m.board.no_part', { ref })); p.padNets[pad] = net; if (net) this.nets.add(net); }
  addTrack(net, layer, width, pts) { this.nets.add(net); this.tracks.push({ net, layer, width, pts: pts.map((q) => [q[0], q[1]]) }); }
  addVia(net, x, y, drill = this.rules.viaDrill, dia = this.rules.viaDia) { this.nets.add(net); this.vias.push({ net, x, y, drill, dia }); }
  addZone(net, layer, poly, clearance = this.rules.clearance) { this.nets.add(net); this.zones.push({ net, layer, poly: poly.map((q) => [q[0], q[1]]), clearance }); }
  addHole(x, y, drill, plated = false, id = '') { const h = { x, y, drill, plated }; if (id) h.id = String(id); this.holes.push(h); return h; }
  /** A keep-out (0.12 EC.4): kind 'place' (no part taller than `height` mm; 0 = no part at all), 'route' (no copper) or 'via' (no vias); side 'top' | 'bottom' | 'both'. */
  addKeepout(kind, poly, { side = 'both', height = 0, id = '' } = {}) { const k = { id: String(id || 'K' + (this.keepouts.length + 1)), kind: ['place', 'route', 'via'].includes(kind) ? kind : 'place', side: ['top', 'bottom', 'both'].includes(side) ? side : 'both', height: height > 0 ? +height : 0, poly: poly.map((q) => [+q[0], +q[1]]) }; this.keepouts.push(k); return k; }

  /** World placement of a pad: {x, y, shape, w, h, rot, drill, layers[], net, ref, num, poly (outline for rect-like), cap (for round/oval)}. */
  padWorld(part, pad) {
    const bottom = part.side === 'bottom', lx = bottom ? -pad.x : pad.x, r = rotPt([lx, pad.y], part.rot), x = part.x + r[0], y = part.y + r[1];
    const rot = part.rot + (bottom ? -(pad.rot || 0) : (pad.rot || 0)), thru = (pad.drill || 0) > 0;
    const layers = thru ? this.layers.slice() : [bottom !== !!pad.back ? this.layers[this.layers.length - 1] : this.layers[0]];   // pad.back: copper on the side opposite the part
    const out = { x, y, shape: pad.shape, w: pad.w, h: pad.h, rot, drill: pad.drill || 0, plated: pad.plated !== false, layers, net: part.padNets[pad.num] || '', ref: part.ref, num: pad.num, smd: !thru };
    if (pad.tie > 0) out.tie = part.pads.filter((q) => q.tie === pad.tie).map((q) => part.padNets[q.num]).filter(Boolean);   // nets a net-tie footprint joins on purpose
    if (pad.shape === 'circle') out.prim = { k: 'cap', a: [x, y], b: [x, y], r: pad.w / 2 };
    else if (pad.shape === 'oval') { const L = Math.max(pad.w, pad.h), W = Math.min(pad.w, pad.h), ang = (pad.w >= pad.h ? rot : rot + 90) * Math.PI / 180, d = (L - W) / 2; out.prim = { k: 'cap', a: [x - d * Math.cos(ang), y - d * Math.sin(ang)], b: [x + d * Math.cos(ang), y + d * Math.sin(ang)], r: W / 2 }; }
    else if (pad.pts) { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180); out.pts = pad.pts.map(([px, py]) => { const mx = bottom ? -px : px; return [x + mx * c - py * s, y + mx * s + py * c]; }); out.prim = { k: 'poly', pts: out.pts, r: 0 }; }   // a drawn pad: its own outline (points from the pad's centre, in the pad's frame)
    else if (pad.shape === 'roundrect' && pad.rr > 0) { const r = Math.min(0.5, pad.rr) * Math.min(pad.w, pad.h); out.prim = { k: 'poly', pts: rectPoly(x, y, pad.w - 2 * r, pad.h - 2 * r, rot), r }; }   // rounded corners as a smaller rectangle grown by the radius: exact
    else out.prim = { k: 'poly', pts: rectPoly(x, y, pad.w, pad.h, rot), r: 0 }; // rect and roundrect (corner radius ignored: checked as the full rectangle, which is conservative)
    return out;
  }
  /** Courtyard in world coordinates as a polygon. */
  courtyardWorld(part) { const [x0, y0, x1, y1] = part.courtyard, c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => { const lx = part.side === 'bottom' ? [-p[0], p[1]] : p; const r = rotPt(lx, part.rot); return [part.x + r[0], part.y + r[1]]; }); return c; }
  /** Every copper object as {id, kind, net, layers, prim, …}. Tracks become one stadium per segment. */
  items() {
    const out = [];
    for (const part of this.parts) for (const pad of part.pads) { const w = this.padWorld(part, pad); out.push({ id: part.ref + '.' + pad.num, kind: 'pad', net: w.net, layers: w.layers, prim: w.prim, pad: w, ref: part.ref, num: pad.num }); }
    this.tracks.forEach((t, ti) => t.pts.slice(1).forEach((q, i) => out.push({ id: 'track' + ti + '.' + i, kind: 'track', track: ti, net: t.net, layers: [t.layer], prim: { k: 'cap', a: t.pts[i], b: q, r: t.width / 2 }, width: t.width })));
    this.vias.forEach((v, i) => out.push({ id: 'via' + i, kind: 'via', via: i, net: v.net, layers: this.layers.slice(), prim: { k: 'cap', a: [v.x, v.y], b: [v.x, v.y], r: v.dia / 2 }, drill: v.drill }));
    this.zones.forEach((z, i) => out.push({ id: 'zone' + i, kind: 'zone', zone: i, net: z.net, layers: [z.layer], prim: { k: 'poly', pts: z.poly, r: 0 }, clearance: z.clearance }));
    return out;
  }
  /** All drilled holes in world coordinates: {x, y, drill, plated, kind, id}. */
  drills() {
    const out = [];
    for (const part of this.parts) for (const pad of part.pads) if (pad.drill > 0) { const w = this.padWorld(part, pad); out.push({ x: w.x, y: w.y, drill: pad.drill, plated: pad.plated !== false, kind: 'pad', id: part.ref + '.' + pad.num }); }
    this.vias.forEach((v, i) => out.push({ x: v.x, y: v.y, drill: v.drill, plated: true, kind: 'via', id: 'via' + i }));
    this.holes.forEach((h, i) => out.push({ x: h.x, y: h.y, drill: h.drill, plated: !!h.plated, kind: 'hole', id: 'hole' + i }));
    return out;
  }
  extent() { return bbox(this.outline); }
  toJSON() { return { format: FORMAT, version: VERSION, name: this.name, outline: this.outline, ...(outlinePathOf(this) ? { outlinePath: this.outlinePath } : {}), copper: this.copper, thickness: this.thickness, rules: this.rules, parts: this.parts, tracks: this.tracks, vias: this.vias, zones: this.zones, holes: this.holes, keepouts: this.keepouts, ...(this.cutouts.length ? { cutouts: this.cutouts } : {}), ...(this.texts && this.texts.length ? { texts: this.texts } : {}), ...(this.fillKey ? { fillKey: this.fillKey } : {}), ...(this.srcKey ? { srcKey: this.srcKey } : {}) }; }
  /** True while the pours read with a board file still fit its copper (nothing moved, added or taken off since). */
  fillsCurrent() { return !!this.fillKey && this.fillKey === copperKey(this); }
}

/** A short key of a text (FNV-1a, twice). Not a security hash: it tells one version of a file or of the copper from another. */
export function textKey(s) { let a = 0x811c9dc5, b = 0x01000193; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x85ebca6b) >>> 0; } return s.length.toString(36) + '-' + a.toString(36) + '-' + b.toString(36); }
export function copperKey(board) {
  const r = (v) => Math.round(v * 1e4), rows = [];
  for (const t of board.tracks) rows.push('t' + t.net + '|' + t.layer + '|' + r(t.width) + '|' + t.pts.map((p) => r(p[0]) + ',' + r(p[1])).join(';'));
  for (const v of board.vias) rows.push('v' + v.net + '|' + r(v.x) + ',' + r(v.y) + '|' + r(v.dia));
  for (const p of board.parts) rows.push('p' + r(p.x) + ',' + r(p.y) + ',' + r(p.rot) + p.side + p.pads.map((d) => r(d.x) + ',' + r(d.y) + ',' + r(d.w) + ',' + r(d.h) + (p.padNets[d.num] || '')).join(';'));
  for (const z of board.zones) rows.push('z' + z.net + '|' + z.layer + '|' + z.poly.map((p) => r(p[0]) + ',' + r(p[1])).join(';'));
  return textKey(rows.sort().join('\n'));
}

/** Untrusted file → Board. Returns {board, problems}; what could not be read is named and dropped, never guessed. */
export function readBoard(json) {
  const problems = [];
  let d; try { d = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return { board: null, problems: [problem('read.json', say('boardlink.m.board.the_file_is_not_valid'))] }; }
  if (!d || d.format !== FORMAT) return { board: null, problems: [problem('read.format', say('boardlink.m.board.not_a_cc_board_file'))] };
  if (d.version > VERSION) problems.push(problem('read.version', say('boardlink.m.board.the_file_is_a_newer', { version: d.version, VERSION }), { severity: 'warning' }));
  const num = (v) => typeof v === 'number' && Number.isFinite(v), pt = (p) => Array.isArray(p) && p.length >= 2 && num(p[0]) && num(p[1]);
  if (!Array.isArray(d.outline) || d.outline.length < 3 || !d.outline.every(pt)) return { board: null, problems: [...problems, problem('read.outline', say('boardlink.m.board.the_board_outline_needs_at'))] };
  const copper = [1, 2, 4, 6, 8, 10, 12].includes(d.copper) ? d.copper : 2; if (copper !== d.copper) problems.push(problem('read.copper', say('boardlink.m.board.copper_layer_count_is_not', { copper: d.copper }), { severity: 'warning' }));
  const mark = (list, from) => { if (Number.isInteger(from.k) && from.k >= 0) list[list.length - 1].k = from.k; };   // which node of a board file this came from
  const b = new Board({ name: String(d.name || 'board').slice(0, 120), outline: d.outline, copper, rules: d.rules && typeof d.rules === 'object' ? Object.fromEntries(Object.entries(d.rules).filter(([, v]) => num(v) && v >= 0)) : {}, thickness: num(d.thickness) ? d.thickness : 1.6 });
  const op = d.outlinePath;
  if (Array.isArray(op) && op.length >= 2 && op.length <= 2000 && op.every((v) => pt(v) && num(v[2]) && Math.abs(v[2]) <= 100)) {
    b.outlinePath = op.map((v) => [v[0], v[1], v[2]]);
    if (!outlinePathOf(b)) b.outlinePath = null;   // it must say the same outline as the polygon
  }
  for (const p of Array.isArray(d.parts) ? d.parts : []) {
    if (!p || typeof p.ref !== 'string' || !Array.isArray(p.pads) || !num(p.x) || !num(p.y)) { problems.push(problem('read.part', say('boardlink.m.board.a_part_without_a_reference'), { severity: 'warning' })); continue; }
    if (b.part(p.ref)) { problems.push(problem('read.duplicate', say('boardlink.m.board.reference_appears_twice_the_second', { ref: p.ref }), { severity: 'warning' })); continue; }
    const pads = p.pads.filter((q) => q && ['rect', 'circle', 'oval', 'roundrect'].includes(q.shape) && num(q.x) && num(q.y) && num(q.w) && q.w > 0 && num(q.h) && q.h > 0 && String(q.num) !== '').map((q) => ({ num: String(q.num), shape: q.shape, x: q.x, y: q.y, w: q.w, h: q.h, drill: num(q.drill) && q.drill > 0 ? q.drill : 0, plated: q.plated !== false, rot: num(q.rot) ? q.rot : 0, ...(q.back === true ? { back: true } : {}), ...(num(q.rr) && q.rr > 0 ? { rr: q.rr } : {}), ...(Number.isInteger(q.tie) && q.tie > 0 ? { tie: q.tie } : {}), ...(Array.isArray(q.pts) && q.pts.length > 2 && q.pts.length <= 2000 && q.pts.every(pt) ? { pts: q.pts.map((r) => [r[0], r[1]]) } : {}) }));
    if (pads.length !== p.pads.length) problems.push(problem('read.pad', say('boardlink.m.board.unreadable_pad_s_dropped', { ref: p.ref, n: (p.pads.length - pads.length) }), { severity: 'warning' }));
    const cy = Array.isArray(p.courtyard) && p.courtyard.length === 4 && p.courtyard.every(num) ? p.courtyard : bbox(pads.flatMap((q) => [[q.x - q.w / 2, q.y - q.h / 2], [q.x + q.w / 2, q.y + q.h / 2]]));
    const padNets = {}; if (p.padNets && typeof p.padNets === 'object') for (const [k, v] of Object.entries(p.padNets)) if (typeof v === 'string') padNets[k] = v;
    b.addPart(p.ref, { name: String(p.footprint || ''), pads, courtyard: cy, silk: Array.isArray(p.silk) ? p.silk.filter((l) => Array.isArray(l) && l.every(pt)) : [] }, { x: p.x, y: p.y, rot: num(p.rot) ? p.rot : 0, side: p.side === 'bottom' ? 'bottom' : 'top', value: String(p.value || ''), padNets, locked: !!p.locked, part: String(p.part || ''), kind: typeof p.kind === 'string' && /^[A-Za-z0-9_]{1,32}$/.test(p.kind) ? p.kind : '', height: num(p.height) && p.height > 0 ? p.height : 0 }); mark(b.parts, p);
  }
  for (const t of Array.isArray(d.tracks) ? d.tracks : []) { if (t && b.layers.includes(t.layer) && num(t.width) && t.width > 0 && Array.isArray(t.pts) && t.pts.length >= 2 && t.pts.every(pt)) { b.addTrack(String(t.net || ''), t.layer, t.width, t.pts); if (t.hand === true) b.tracks[b.tracks.length - 1].hand = true; mark(b.tracks, t); } else problems.push(problem('read.track', say('boardlink.m.board.a_track_with_a_bad'), { severity: 'warning' })); }
  for (const v of Array.isArray(d.vias) ? d.vias : []) { if (v && num(v.x) && num(v.y) && num(v.drill) && v.drill > 0 && num(v.dia) && v.dia > v.drill) { b.addVia(String(v.net || ''), v.x, v.y, v.drill, v.dia); if (v.hand === true) b.vias[b.vias.length - 1].hand = true; mark(b.vias, v); } else problems.push(problem('read.via', say('boardlink.m.board.a_via_with_a_bad'), { severity: 'warning' })); }
  for (const z of Array.isArray(d.zones) ? d.zones : []) { if (z && b.layers.includes(z.layer) && Array.isArray(z.poly) && z.poly.length >= 3 && z.poly.every(pt)) { b.addZone(String(z.net || ''), z.layer, z.poly, num(z.clearance) ? z.clearance : b.rules.clearance); mark(b.zones, z); if (Array.isArray(z.fill) && z.fill.every((l) => Array.isArray(l) && l.length > 2 && l.every(pt))) b.zones[b.zones.length - 1].fill = z.fill; } else problems.push(problem('read.zone', say('boardlink.m.board.a_zone_with_a_bad'), { severity: 'warning' })); }
  for (const h of Array.isArray(d.holes) ? d.holes : []) if (h && num(h.x) && num(h.y) && num(h.drill) && h.drill > 0) b.addHole(h.x, h.y, h.drill, !!h.plated, typeof h.id === 'string' ? h.id.slice(0, 40) : ''), mark(b.holes, h);
  for (const k of Array.isArray(d.keepouts) ? d.keepouts : []) { if (k && Array.isArray(k.poly) && k.poly.length >= 3 && k.poly.every(pt)) b.addKeepout(k.kind, k.poly, { side: k.side, height: num(k.height) ? k.height : 0, id: typeof k.id === 'string' ? k.id.slice(0, 40) : '' }), mark(b.keepouts, k); else problems.push(problem('read.keepout', say('boardlink.m.board.a_keep_out_without_a'), { severity: 'warning' })); }
  for (const c of Array.isArray(d.cutouts) ? d.cutouts : []) { if (Array.isArray(c) && c.length >= 3 && c.every(pt)) b.cutouts.push(c.map((q) => [+q[0], +q[1]])); else problems.push(problem('read.cutout', say('boardlink.m.board.a_cut_out_without_a'), { severity: 'warning' })); }
  if (Array.isArray(d.texts)) { b.texts = d.texts.filter((t) => t && typeof t.s === 'string' && num(t.x) && num(t.y) && typeof t.layer === 'string').map((t) => ({ s: t.s.slice(0, 400), x: t.x, y: t.y, rot: num(t.rot) ? t.rot : 0, h: num(t.h) && t.h > 0 ? t.h : 1, mirror: !!t.mirror, layer: t.layer.slice(0, 40), ...(Number.isInteger(t.k) ? { k: t.k } : {}) })); }
  if (typeof d.fillKey === 'string') b.fillKey = d.fillKey.slice(0, 60);
  if (typeof d.srcKey === 'string') b.srcKey = d.srcKey.slice(0, 60);
  return { board: b, problems };
}

/**
 * Schematic-to-board: netlist = {parts: [{ref, footprint, value?, part?}], nets: [{name, pins: ['R1:1', …]}]} (the shape lib/schematic's netlist() gives, with
 * parts from its symbols). lib = {name: footprint}. Unplaced parts go to (0,0) with `placed: false` noted in the result; place() moves them.
 * pinMap (optional): {ref: {pin: padNumber}} when schematic pin ids differ from pad numbers.
 */
export function fromNetlist(board, netlist, lib, pinMap = {}) {
  const problems = [], placed = [];
  for (const q of netlist.parts) {
    const fp = lib[q.footprint]; if (!fp) { problems.push(problem('import.footprint', say('boardlink.m.board.footprint_is_not_in_the', { ref: q.ref, footprint: q.footprint }), { ref: q.ref, fix: say('boardlink.m.board.choose_a_footprint_for', { ref: q.ref }) })); continue; }
    if (board.part(q.ref)) { problems.push(problem('import.duplicate', say('boardlink.m.board.is_already_on_the_board', { ref: q.ref }), { severity: 'warning', ref: q.ref })); continue; }
    board.addPart(q.ref, fp, { value: q.value || '', part: q.part || '', kind: q.type || '' }); placed.push(q.ref);
  }
  const used = new Set();
  for (const n of netlist.nets) for (const pin of n.pins) {
    const i = pin.lastIndexOf(':'), ref = pin.slice(0, i), pn = pin.slice(i + 1), part = board.part(ref);
    if (!part) { if (!netlist.parts.some((q) => q.ref === ref)) problems.push(problem('import.unknown-part', say('boardlink.m.board.net_lists_but_no_part', { name: n.name, pin, ref }), { net: n.name })); continue; }
    const pad = pinMap[ref]?.[pn] ?? pn;
    if (!part.pads.some((p) => p.num === String(pad))) { problems.push(problem('import.no-pad', say('boardlink.m.board.has_no_pad_for_pin', { ref, footprint: part.footprint, pad, pn, name: n.name }), { net: n.name, ref, fix: say('boardlink.m.board.map_the_pin_to_a') })); continue; }
    if (part.padNets[pad] && part.padNets[pad] !== n.name) { problems.push(problem('import.pad-two-nets', say('boardlink.m.board.is_on_both_and', { ref, pad, padNets: part.padNets[pad], name: n.name }), { ref, net: n.name })); continue; }
    board.setNet(ref, String(pad), n.name); used.add(ref + '.' + pad);
  }
  for (const ref of placed) for (const p of board.part(ref).pads) if (!used.has(ref + '.' + p.num)) problems.push(problem('import.pad-unconnected', say('boardlink.m.board.is_on_no_net', { ref, num: p.num }), { severity: 'info', ref }));
  return { placed, problems };
}
