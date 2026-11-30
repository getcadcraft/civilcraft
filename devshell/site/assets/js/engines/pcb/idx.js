/* SPDX-License-Identifier: Apache-2.0 */
/**
 * idx.js (0.12 EC.4) — IDX messages (the XML board collaboration format built on the EDMD schema): a baseline (the whole board), a change
 * message (one proposal) and a response (accepted or refused), written and read back. DOM-free, own small XML reader.
 *
 * UNVERIFIED: NOT CHECKED AGAINST THE IDX SPECIFICATION. Everywhere a person meets IDX in the Board to enclosure add-on says so
 * (panel, buttons, help, listing, verification.json); keep that wording when this file changes.
 *
 * NOT CHECKED AGAINST THE SCHEMA. The schema and its implementation guidelines could not be opened from this machine this round
 * (2026-11-24), so the element names, namespaces and geometry type words below are written from working knowledge of the format's shape:
 * an EDMDDataSet with a Header, a Body of points, curves, curve sets with a lower and an upper bound, shape elements, items and item
 * instances with a 2-D transformation, and a ProcessInstruction that says what the message is (SendInformation = baseline, SendChanges = a
 * proposal whose Change records name the new item and the item it replaces, and a response that accepts or refuses). The files were not
 * validated against the schema and not opened in another program: expect a real program to refuse them until that is done (EC.4.2).
 * What is certain is our own round trip: what this file writes, it reads back to the same board and the same changes.
 *
 * Conventions here: millimetres; z = 0 is the board's top face (enclosure.js), so the board's curve set runs from -thickness to 0; every
 * object is one assembly item with one instance: BOARD, HOLE_<id>, KEEPOUT_<id>, COMP_<reference>. Side and part number travel as user
 * properties (SIDE, PARTNUMBER, KIND).
 */
import { Board, problem } from './board.js';
import { polyArea } from './geom.js';
import { partHeight } from './enclosure.js';
import { ensureHoleIds } from './collab.js';
import { msg as say } from './messages.js';

const NS = { foundation: 'http://www.prostep.org/EDMD/Foundation', pdm: 'http://www.prostep.org/EDMD/PDM', d2: 'http://www.prostep.org/EDMD/2D', property: 'http://www.prostep.org/EDMD/Property', computational: 'http://www.prostep.org/EDMD/Computational', administration: 'http://www.prostep.org/EDMD/Administration', xsi: 'http://www.w3.org/2001/XMLSchema-instance' };
export const IDX_GEOMETRY = { outline: 'BOARD_OUTLINE', plated: 'HOLE_PLATED', nonplated: 'HOLE_NON_PLATED', place: 'KEEPOUT_AREA_COMPONENT', route: 'KEEPOUT_AREA_ROUTE', via: 'KEEPOUT_AREA_VIA', part: 'COMPONENT' };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v) => { const s = (+v).toFixed(6).replace(/\.?0+$/, ''); return s === '-0' || s === '' ? '0' : s; };
const el = (name, attrs, ...kids) => '<' + name + Object.entries(attrs || {}).map(([k, v]) => ' ' + k + '="' + esc(v) + '"').join('') + (kids.length ? '>' + kids.flat().join('') + '</' + name + '>' : '/>');
const val = (name, v) => el(name, null, el('property:Value', null, n(v)));
const prop = (k, v) => el('foundation:UserProperty', { 'xsi:type': 'property:EDMDUserSimpleProperty' }, el('property:Key', null, el('foundation:SystemScope', null, 'CadCraft'), el('foundation:ObjectName', null, esc(k))), el('property:Value', null, esc(v)));
const safe = (s) => String(s).replace(/[^A-Za-z0-9_.-]/g, '_');

class Body {
  constructor() { this.out = []; this.k = 0; }
  id(p) { return p + (++this.k); }
  point(x, y) { const id = this.id('PT'); this.out.push(el('foundation:CartesianPoint', { id, 'xsi:type': 'd2:EDMDCartesianPoint' }, val('d2:X', x), val('d2:Y', y))); return id; }
  poly(pts) { const id = this.id('PL'), ids = pts.map((p) => this.point(p[0], p[1])); this.out.push(el('foundation:PolyLine', { id, 'xsi:type': 'd2:EDMDPolyLine' }, [...ids, ids[0]].map((i) => el('d2:Point', null, i)))); return id; }
  circle(x, y, d) { const id = this.id('CC'), c = this.point(x, y); this.out.push(el('foundation:CircleCenter', { id, 'xsi:type': 'd2:EDMDCircleCenter' }, el('d2:CenterPoint', null, c), val('d2:Diameter', d))); return id; }
  shape(curve, lo, hi, inverted = false) {
    const cs = this.id('CS'), se = this.id('SE');
    this.out.push(el('foundation:CurveSet2d', { id: cs, 'xsi:type': 'd2:EDMDCurveSet2d' }, el('d2:ShapeDescriptionType', null, 'GeometricModel'), lo === null ? '' : val('d2:LowerBound', lo), hi === null ? '' : val('d2:UpperBound', hi), el('d2:DetailedGeometricModelElement', null, curve)));
    this.out.push(el('foundation:ShapeElement', { id: se, 'xsi:type': 'pdm:EDMDShapeElement' }, el('pdm:ShapeElementType', null, 'FeatureShapeElement'), el('pdm:Inverted', null, inverted ? 'true' : 'false'), el('pdm:DefiningShape', null, cs)));
    return se;
  }
  /** One object: a single item with its shapes and an assembly item with one instance. */
  object(id, geometry, name, shapes, props = {}, tf = null) {
    const single = id + '_SHAPE';
    this.out.push(el('foundation:Item', { id: single, 'xsi:type': 'pdm:EDMDItem' }, el('foundation:Name', null, esc(name)), el('pdm:ItemType', null, 'single'), shapes.map((s) => el('pdm:Shape', null, s))));
    const t = tf || { c: 1, s: 0, x: 0, y: 0 };
    this.out.push(el('foundation:Item', { id, geometryType: geometry, 'xsi:type': 'pdm:EDMDItem' }, el('foundation:Name', null, esc(name)), el('pdm:ItemType', null, 'assembly'), Object.entries(props).map(([k, v]) => prop(k, v)),
      el('pdm:ItemInstance', { id: id + '_INST' }, el('pdm:InstanceName', null, el('foundation:SystemScope', null, 'CadCraft'), el('foundation:ObjectName', null, esc(name))),
        el('pdm:Transformation', null, el('pdm:TransformationType', null, 'd2'), el('pdm:xx', null, n(t.c)), el('pdm:xy', null, n(-t.s)), el('pdm:yx', null, n(t.s)), el('pdm:yy', null, n(t.c)), val('pdm:tx', t.x), val('pdm:ty', t.y)), el('pdm:Item', null, single))));
    return id;
  }
}
const ccw = (p) => (polyArea(p) >= 0 ? p : p.slice().reverse());
function putOutline(B, board, outline = board.outline) { const shapes = [B.shape(B.poly(ccw(outline)), -board.thickness, 0)]; for (const c of board.cutouts || []) shapes.push(B.shape(B.poly(c), -board.thickness, 0, true)); return B.object('BOARD', IDX_GEOMETRY.outline, board.name || 'board', shapes); }
const putHole = (B, board, h) => B.object('HOLE_' + safe(h.id), h.plated ? IDX_GEOMETRY.plated : IDX_GEOMETRY.nonplated, h.id, [B.shape(B.circle(h.x, h.y, h.drill), -board.thickness, 0, true)]);
const putKeepout = (B, k) => B.object('KEEPOUT_' + safe(k.id), IDX_GEOMETRY[k.kind], k.id, [B.shape(B.poly(ccw(k.poly)), k.kind === 'place' ? k.height : 0, null)], { SIDE: k.side.toUpperCase(), KIND: k.kind });
function putPart(B, p, pose = p) {
  const [x0, y0, x1, y1] = p.courtyard, r = pose.rot * Math.PI / 180, { h, placeholder } = partHeight(p);
  return B.object('COMP_' + safe(p.ref), IDX_GEOMETRY.part, p.ref, [B.shape(B.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), 0, h)], { SIDE: (pose.side || p.side).toUpperCase(), PARTNUMBER: p.part || '', PACKAGE: p.footprint || '', ROTATION: n(pose.rot), ...(placeholder ? { HEIGHT_IS_PLACEHOLDER: 'true' } : {}) }, { c: Math.cos(r), s: Math.sin(r), x: pose.x, y: pose.y });
}
function doc(header, body, instruction) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + el('foundation:EDMDDataSet', Object.fromEntries(Object.entries(NS).map(([k, v]) => ['xmlns:' + k, v])),
    '\n' + el('foundation:Header', { 'xsi:type': 'foundation:EDMDHeader' }, el('foundation:Description', null, esc(header.description)), el('foundation:CreatorCompany', null, esc(header.company || '')), el('foundation:CreatorSystem', null, 'CadCraft lib-pcb'), el('foundation:GlobalUnitLength', null, 'UNIT_MM'), el('foundation:CreationDateTime', null, esc(header.date || '1970-01-01T00:00:00Z'))),
    '\n' + el('foundation:Body', { 'xsi:type': 'foundation:EDMDDataSetBody' }, body.out.map((x) => '\n' + x), '\n'), '\n' + instruction + '\n') + '\n';
}

/** The whole board as a baseline message. opts: date, by ('electrical' | 'mechanical'). */
export function writeIdxBaseline(board, opts = {}) {
  ensureHoleIds(board);
  const B = new Body(); putOutline(B, board); for (const h of board.holes) putHole(B, board, h); for (const k of board.keepouts || []) putKeepout(B, k); for (const p of board.parts) putPart(B, p);
  return doc({ description: 'Baseline of ' + (board.name || 'board'), date: opts.date }, B, el('foundation:ProcessInstruction', { 'xsi:type': 'computational:EDMDProcessInstructionSendInformation' }, el('computational:Actor', null, esc(opts.by || 'electrical')))); // i18n-ignore: text written into a file other programs read
}
/** One proposal (collab.js) as a change message. `board` is the agreed board the proposal is made against (shapes of moved parts come from it). */
export function writeIdxChanges(proposal, board, opts = {}) {
  const B = new Body(), ch = [], rec = (neu, old, del) => ch.push(el('computational:Change', null, neu ? el('computational:NewItem', null, neu) : '', old ? el('computational:PredecessorItem', null, old) : '', del ? el('computational:DeletedInstanceName', null, el('foundation:SystemScope', null, 'CadCraft'), el('foundation:ObjectName', null, esc(del))) : ''));
  for (const c of proposal.changes) {
    if (c.kind === 'outline') rec(putOutline(B, board, c.to), 'BOARD');
    else if (c.kind === 'hole-add') rec(putHole(B, board, { id: c.hole.id || 'NEW', ...c.hole }));
    else if (c.kind === 'hole-move') { const h = board.holes.find((x) => x.id === c.id) || { drill: 1, plated: false }; rec(putHole(B, board, { id: c.id, x: c.to[0], y: c.to[1], drill: c.drill ? c.drill.to : h.drill, plated: h.plated }), 'HOLE_' + safe(c.id)); }
    else if (c.kind === 'hole-remove') rec(null, 'HOLE_' + safe(c.id), c.id);
    else if (c.kind === 'keepout-add') rec(putKeepout(B, { id: 'NEW', side: 'both', height: 0, ...c.keepout }));
    else if (c.kind === 'keepout-change') rec(putKeepout(B, { ...c.to, id: c.id }), 'KEEPOUT_' + safe(c.id));
    else if (c.kind === 'keepout-remove') rec(null, 'KEEPOUT_' + safe(c.id), c.id);
    else if (c.kind === 'part-move') { const p = board.part(c.ref) || { ref: c.ref, courtyard: [-1, -1, 1, 1], height: 0, side: 'top' }; rec(putPart(B, p, { rot: p.rot || 0, side: p.side, ...c.to }), 'COMP_' + safe(c.ref)); }
  }
  return doc({ description: proposal.note || 'Proposed changes', date: opts.date || proposal.at }, B, el('foundation:ProcessInstruction', { id: proposal.id, 'xsi:type': 'computational:EDMDProcessInstructionSendChanges' }, el('computational:Actor', null, esc(proposal.by)), el('computational:Changes', null, ch))); // i18n-ignore: text written into a file other programs read
}
/** The answer to a proposal: accepted or refused, with the comment. */
export function writeIdxResponse(proposal, opts = {}) {
  return doc({ description: 'Response to ' + proposal.id, date: opts.date || proposal.decidedAt }, new Body(), el('foundation:ProcessInstruction', { id: proposal.id, 'xsi:type': 'computational:EDMDProcessInstructionSendChanges' }, el('computational:Actor', null, esc(proposal.decidedBy || '')), el('computational:Accept', null, proposal.status === 'accepted' ? 'true' : 'false'), el('computational:Comment', null, esc(proposal.comment || '')))); // i18n-ignore: text written into a file other programs read
}

// ---- reading --------------------------------------------------------------------------------------------------------------------
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
/** A small XML reader: elements, attributes and text (no DTD, no entities of its own). → { name, attrs, kids, text } or throws. Prefixes are dropped from names. */
export function parseXmlLite(text) {
  const src = String(text).replace(/^﻿/, ''), root = { name: '#root', attrs: {}, kids: [], text: '' }, stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) { if (stack.length < 2 || top.raw !== m[2]) throw new Error('The XML is not well formed near </' + m[2] + '>.'); stack.pop(); }
    else if (m[3] !== undefined) {
      const attrs = {}; const ar = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a; while ((a = ar.exec(m[4] || ''))) attrs[a[1].replace(/^.*:(?=type$)/, 'xsi:')] = unesc(a[2] ?? a[3]);
      const node = { name: m[3].replace(/^[^:]*:/, ''), raw: m[3], attrs, kids: [], text: '' }; top.kids.push(node); if (!m[5]) stack.push(node);
      if (stack.length > 200) throw new Error(say('boardlink.m.idx.the_xml_is_nested_too'));
    } else if (m[6] !== undefined) top.text += unesc(m[6]);
  }
  if (stack.length !== 1 || root.kids.length !== 1) throw new Error(say('boardlink.m.idx.the_xml_is_not_well'));
  return root.kids[0];
}
const kid = (e, name) => (e ? e.kids.find((k) => k.name === name) : null) || null;
const kids = (e, name) => (e ? e.kids.filter((k) => k.name === name) : []);
const txt = (e) => (e ? e.text.trim() : '');
const pv = (e) => { const v = kid(e, 'Value'); const x = parseFloat(v ? txt(v) : txt(e)); return Number.isFinite(x) ? x : null; };

/**
 * An IDX message → { kind 'baseline' | 'changes' | 'response', board? (baseline), changes? + proposal { id, by, note } (changes), accept? + comment? (response), problems }.
 * opts.board: the agreed board, used to fill what a change message does not carry (where a moved hole or part came from).
 */
export function readIdx(xml, opts = {}) {
  const problems = []; let root;
  try { root = parseXmlLite(xml); } catch (e) { return { kind: null, problems: [problem('idx.read.xml', e.message)] }; }
  if (root.name !== 'EDMDDataSet') return { kind: null, problems: [problem('idx.read.root', say('boardlink.m.idx.not_an_idx_message_the'))] };
  const body = kid(root, 'Body'), pi = kid(root, 'ProcessInstruction'), header = kid(root, 'Header');
  const unit = txt(kid(header, 'GlobalUnitLength')), k = /INCH/i.test(unit) ? 25.4 : /MIL|THOU/i.test(unit) ? 0.0254 : /CM/i.test(unit) ? 10 : 1;
  const byId = new Map(); for (const e of body ? body.kids : []) if (e.attrs.id) byId.set(e.attrs.id, e);
  const point = (id) => { const e = byId.get(id); const x = pv(kid(e, 'X')), y = pv(kid(e, 'Y')); return x === null || y === null ? null : [x * k, y * k]; };
  const shapeOf = (seId) => {
    const se = byId.get(seId), cs = byId.get(txt(kid(se, 'DefiningShape'))); if (!cs) return null;
    const curve = byId.get(txt(kid(cs, 'DetailedGeometricModelElement'))), lo = pv(kid(cs, 'LowerBound')), hi = pv(kid(cs, 'UpperBound')), out = { inverted: txt(kid(se, 'Inverted')) === 'true', lo: lo === null ? null : lo * k, hi: hi === null ? null : hi * k };
    if (!curve) return null;
    if (curve.name === 'PolyLine') { const pts = kids(curve, 'Point').map((p) => point(txt(p))); if (pts.some((p) => !p)) return null; if (pts.length > 1 && Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 && Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop(); out.poly = pts; }
    else if (curve.name === 'CircleCenter') { const c = point(txt(kid(curve, 'CenterPoint'))), d = pv(kid(curve, 'Diameter')); if (!c || !(d > 0)) return null; out.circle = { c, d: d * k }; }
    else { problems.push(problem('idx.read.curve', say('boardlink.m.idx.a_curve_of_kind_is', { name: curve.name }), { severity: 'warning' })); return null; }
    return out;
  };
  const objects = [];
  for (const it of kids(body, 'Item')) {
    if (txt(kid(it, 'ItemType')) !== 'assembly') continue;
    const inst = kid(it, 'ItemInstance'), single = byId.get(txt(kid(inst, 'Item'))), tf = kid(inst, 'Transformation'), props = {};
    for (const p of kids(it, 'UserProperty')) props[txt(kid(kid(p, 'Key'), 'ObjectName'))] = txt(kid(p, 'Value'));
    const xx = parseFloat(txt(kid(tf, 'xx'))), yx = parseFloat(txt(kid(tf, 'yx')));
    objects.push({ id: it.attrs.id, geometry: it.attrs.geometryType || '', name: txt(kid(kid(inst, 'InstanceName'), 'ObjectName')) || txt(kid(it, 'Name')), props, shapes: kids(single, 'Shape').map((s) => shapeOf(txt(s))).filter(Boolean),
      x: (pv(kid(tf, 'tx')) || 0) * k, y: (pv(kid(tf, 'ty')) || 0) * k, rot: Number.isFinite(xx) && Number.isFinite(yx) ? Math.atan2(yx, xx) * 180 / Math.PI : 0 });
  }
  const sideOf = (o, dflt) => { const s = (o.props.SIDE || '').toLowerCase(); return ['top', 'bottom', 'both'].includes(s) ? s : dflt; };
  const asHole = (o) => { const s = o.shapes.find((x) => x.circle); return s ? { id: o.name, x: s.circle.c[0], y: s.circle.c[1], drill: s.circle.d, plated: o.geometry === IDX_GEOMETRY.plated } : null; };
  const asKeepout = (o) => { const s = o.shapes.find((x) => x.poly); const kind = o.geometry === IDX_GEOMETRY.route ? 'route' : o.geometry === IDX_GEOMETRY.via ? 'via' : 'place'; return s ? { id: o.name, kind, side: sideOf(o, 'both'), height: kind === 'place' && s.lo > 0 ? s.lo : 0, poly: s.poly } : null; };
  const rotOf = (o) => { const r = parseFloat(o.props.ROTATION); return Number.isFinite(r) ? r : Math.round(o.rot * 1e6) / 1e6; };
  const type = pi ? pi.attrs['xsi:type'] || '' : '';
  if (/SendInformation/.test(type) || !pi) {
    const ol = objects.find((o) => o.geometry === IDX_GEOMETRY.outline), main = ol && ol.shapes.find((s) => s.poly && !s.inverted);
    if (!main) return { kind: 'baseline', board: null, problems: [...problems, problem('idx.read.outline', say('boardlink.m.idx.the_message_has_no_board'))] };
    const board = new Board({ name: ol.name.slice(0, 120), outline: main.poly, thickness: main.lo !== null && main.hi !== null && main.hi - main.lo > 0 ? main.hi - main.lo : 1.6 }); board.cutouts = ol.shapes.filter((s) => s.poly && s.inverted).map((s) => s.poly);
    for (const o of objects) {
      if (o === ol) continue;
      if (o.geometry === IDX_GEOMETRY.plated || o.geometry === IDX_GEOMETRY.nonplated) { const h = asHole(o); if (h) board.addHole(h.x, h.y, h.drill, h.plated, h.id); }
      else if ([IDX_GEOMETRY.place, IDX_GEOMETRY.route, IDX_GEOMETRY.via].includes(o.geometry)) { const q = asKeepout(o); if (q) board.addKeepout(q.kind, q.poly, q); }
      else if (o.geometry === IDX_GEOMETRY.part) {
        const s = o.shapes.find((x) => x.poly); if (!s || board.part(o.name)) { problems.push(problem('idx.read.part', say('boardlink.m.idx.component_has_no_outline_or', { name: o.name }), { severity: 'warning' })); continue; }
        const xs = s.poly.map((p) => p[0]), ys = s.poly.map((p) => p[1]);
        board.addPart(o.name, { name: o.props.PACKAGE || '', pads: [], courtyard: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], silk: [] }, { x: o.x, y: o.y, rot: rotOf(o), side: sideOf(o, 'top') === 'bottom' ? 'bottom' : 'top', part: o.props.PARTNUMBER || '', height: o.props.HEIGHT_IS_PLACEHOLDER === 'true' ? 0 : Math.max(0, (s.hi || 0) - (s.lo || 0)) });
      } else problems.push(problem('idx.read.item', say('boardlink.m.idx.an_item_of_geometry_type', { geometry: o.geometry }), { severity: 'warning' }));
    }
    return { kind: 'baseline', board, by: txt(kid(pi, 'Actor')), problems };
  }
  const accept = kid(pi, 'Accept');
  if (accept) return { kind: 'response', proposal: { id: pi.attrs.id || '' }, accept: txt(accept) === 'true', by: txt(kid(pi, 'Actor')), comment: txt(kid(pi, 'Comment')), problems };
  const base = opts.board || null, changes = [], obj = (id) => objects.find((o) => o.id === id) || null;
  for (const c of kids(kid(pi, 'Changes'), 'Change')) {
    const neu = obj(txt(kid(c, 'NewItem'))), old = txt(kid(c, 'PredecessorItem')), del = kid(c, 'DeletedInstanceName'), name = old.replace(/^(HOLE|KEEPOUT|COMP)_/, '');
    if (neu && neu.geometry === IDX_GEOMETRY.outline) { const s = neu.shapes.find((x) => x.poly && !x.inverted); if (s) changes.push({ kind: 'outline', ...(base ? { from: base.outline.map((p) => p.slice()) } : {}), to: s.poly }); }
    else if (del && /^HOLE_/.test(old)) { const h = base && base.holes.find((x) => x.id === txt(kid(del, 'ObjectName'))); changes.push({ kind: 'hole-remove', id: txt(kid(del, 'ObjectName')), ...(h ? { hole: { ...h } } : {}) }); }
    else if (del && /^KEEPOUT_/.test(old)) { const q = base && base.keepouts.find((x) => x.id === txt(kid(del, 'ObjectName'))); changes.push({ kind: 'keepout-remove', id: txt(kid(del, 'ObjectName')), ...(q ? { keepout: JSON.parse(JSON.stringify(q)) } : {}) }); }
    else if (neu && (neu.geometry === IDX_GEOMETRY.plated || neu.geometry === IDX_GEOMETRY.nonplated)) {
      const h = asHole(neu); if (!h) continue;
      if (!old) { if (h.id === 'NEW') delete h.id; changes.push({ kind: 'hole-add', hole: h }); }
      else { const b = base && base.holes.find((x) => x.id === neu.name); changes.push({ kind: 'hole-move', id: neu.name, ...(b ? { from: [b.x, b.y] } : {}), to: [h.x, h.y], ...(b && Math.abs(b.drill - h.drill) > 1e-6 ? { drill: { from: b.drill, to: h.drill } } : {}) }); }
    }
    else if (neu && [IDX_GEOMETRY.place, IDX_GEOMETRY.route, IDX_GEOMETRY.via].includes(neu.geometry)) {
      const q = asKeepout(neu); if (!q) continue;
      if (!old) { if (q.id === 'NEW') delete q.id; changes.push({ kind: 'keepout-add', keepout: q }); }
      else { const b = base && base.keepouts.find((x) => x.id === neu.name); changes.push({ kind: 'keepout-change', id: neu.name, ...(b ? { from: JSON.parse(JSON.stringify(b)) } : {}), to: q }); }
    }
    else if (neu && neu.geometry === IDX_GEOMETRY.part) { const b = base && base.part(neu.name); changes.push({ kind: 'part-move', ref: neu.name, ...(b ? { from: { x: b.x, y: b.y, rot: b.rot, side: b.side } } : {}), to: { x: neu.x, y: neu.y, rot: rotOf(neu), side: sideOf(neu, 'top') === 'bottom' ? 'bottom' : 'top' } }); }
    else problems.push(problem('idx.read.change', say('boardlink.m.idx.a_change_record_could_not', { name: (old || name || 'unnamed') }), { severity: 'warning' }));
  }
  return { kind: 'changes', proposal: { id: pi.attrs.id || '', by: txt(kid(pi, 'Actor')), note: txt(kid(header, 'Description')) }, changes, problems };
}
