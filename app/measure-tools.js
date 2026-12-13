/* SPDX-License-Identifier: Apache-2.0 */
/**
 * measure-tools.js — the arithmetic of the plan's measure and label tools (0.12 SU.2032, suggestion #2032): a two-point 3D measure,
 * station / offset / elevation along any line, and the plan labels kept in the project file. No DOM: bin/test-civilcraft-measure-tools.mjs
 * drives it as the page does (measure-tools-ui.js is the window and the clicks). Lengths in the project's unit (ft or m).
 *
 *   twoPoint(a, b) → { h, dx, dy, dz | null, slope | null (straight-line), grade | null (%), ratio | null (H:1, horizontal per 1 vertical;
 *                      Infinity when flat), dir (radians from east, counter-clockwise), a, b }      a, b = { x, y, z | null }
 *   twoPointText(m, { units, dec }) → plain text lines (the Copy button)
 *   linearElements(state, alOf) → [{ kind, ref, name, pts, closed, al? }]   every line a station can be measured along: alignments (their
 *                      own stations), feature lines, breaklines, pads, parcels, masses, saved section lines (station 0 at the first vertex)
 *   nearestElement(elements, p, tol) → { el, d } | null
 *   stationOffset(el, x, y) → { sta, off (right = +), x, y (the foot), outside, dist } | null
 *   cleanLabels(list, id) → labels (untrusted: the project file)
 *   labelLines(label, env) → [text, …]          env = { units, resolve(ref) → element | null, zAt(x, y) → z | null }
 *   labelItems(labels, env, mmPerUnit) → plan scene items on layer C-ANNO-LABL (screen, PDF, DXF and DWG draw them)
 *
 * label = { id 'lb<n>', kind 'soe' | 'point' | 'slope' | 'bearing', x, y, z? (an elevation it snapped to), show: { n, e, z }, dec (0-4), mm (paper height),
 *           soe: ref { kind, id | i, name }, sta, off (as placed: kept when the line is gone); slope: x2, y2, z2? }
 *   bearing (0.15 s-2732): the direction of ONE straight piece of a line, ref + seg (the piece's number: the vertex it starts at; an alignment's own
 *           straight elements count from 0), x y x2 y2 = the piece as placed (kept when the line is gone), mode 'bearing' | 'azimuth', dist (true = with the
 *           length). segmentOf(state, ref, seg, alOf) → { a, b } | null finds the piece now, so a moved or edited line moves its label.
 *   curve (s-2732 follow-up): the same for ONE circular piece (a drawn arc, a parcel / pad / mass / feature-line curve, an alignment curve; a spiral is left
 *           out), ref + seg, cx cy r turn (+1 left, -1 right) and the ends as placed, curveOf(state, ref, seg, alOf) → { a, b, c, r, turn, delta } | null finds it now.
 *           `fields` (bearing and curve labels): the ticked fields in the person's order, one to a line (survey-tools.js LINE_FIELDS / CURVE_FIELDS);
 *           `flip` puts the text on the other side of the line or curve.
 * The station, offset and elevation of a label are worked out again whenever the plan is drawn, so a label follows its line and the surface;
 * an elevation it snapped to (a survey point, a feature line) stays.
 */
import { t } from './i18n.js';
import { formatStation, fixed, bearing } from './units.js';
import { flatten, arcOf } from './featureline.js';
import { lineLabelText, linePlacement, curveFacts, curveLines, lineLines, stackPlacement, cleanFields, DEFAULT_CURVE_FIELDS } from './survey-tools.js';   // 0.15 s-2732: bearing / azimuth labels

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const list = (v) => (Array.isArray(v) ? v : []);
export const LAYER = 'C-ANNO-LABL';
export const KINDS = ['soe', 'point', 'slope', 'bearing', 'curve'];
export const MAX_LABELS = 5000;

export function twoPoint(a, b) {
  if (!a || !b || !fin(a.x) || !fin(a.y) || !fin(b.x) || !fin(b.y)) return null;
  const dx = b.x - a.x, dy = b.y - a.y, h = Math.hypot(dx, dy);
  const dz = fin(a.z) && fin(b.z) ? b.z - a.z : null;
  return {
    a: { x: a.x, y: a.y, z: fin(a.z) ? a.z : null }, b: { x: b.x, y: b.y, z: fin(b.z) ? b.z : null },
    h, dx, dy, dz, slope: dz === null ? null : Math.hypot(h, dz),
    grade: dz === null || h < 1e-12 ? null : (dz / h) * 100,
    ratio: dz === null || h < 1e-12 ? null : Math.abs(dz) < 1e-12 ? Infinity : h / Math.abs(dz),
    dir: Math.atan2(dy, dx),
  };
}

/** "40.00:1", or the word for flat. */
export function ratioText(r, dec = 2) { return r === null ? '' : r === Infinity ? t('mt.flat') : fixed(r, dec) + ':1'; }
export function gradeText(g, dec = 2) { return g === null ? '' : (g > 0 ? '+' : '') + fixed(g, dec) + '%'; }

/** The two-point result as text a person pastes into a text editor (one value per line, a tab between the name and the value). */
export function twoPointText(m, { units = 'ft', dec = 2 } = {}) {
  if (!m) return '';
  const U = units === 'm' ? 'm' : 'ft', none = t('mt.none');
  const z = (v) => (v === null ? none : fixed(v, dec));
  const rows = [
    [t('mt.r.h'), fixed(m.h, dec) + ' ' + U],
    [t('mt.r.slope'), m.slope === null ? none : fixed(m.slope, dec) + ' ' + U],
    [t('mt.r.ratio'), m.ratio === null ? none : ratioText(m.ratio, dec)],
    [t('mt.r.grade'), m.grade === null ? none : gradeText(m.grade, dec)],
    [t('mt.r.dz'), m.dz === null ? none : fixed(m.dz, dec) + ' ' + U],
    [t('mt.r.bearing'), bearing(m.dir)],
    [t('mt.r.start'), t('mt.r.nez', { n: fixed(m.a.y, dec), e: fixed(m.a.x, dec), z: z(m.a.z) })],
    [t('mt.r.end'), t('mt.r.nez', { n: fixed(m.b.y, dec), e: fixed(m.b.x, dec), z: z(m.b.z) })],
  ];
  return [t('mt.copy.head', { u: U }), ...rows.map(([k, v]) => k + '\t' + v)].join('\n');
}

// ------------------------------------------------------------------ lines to measure along
const ptsOf = (P) => list(P).filter((p) => p && fin(p.x) && fin(p.y)).map((p) => ({ x: p.x, y: p.y, ...(fin(p.z) ? { z: p.z } : {}) }));

export function linearElements(state, alOf = null) {
  const out = [];
  const add = (kind, ref, name, pts, closed = false, al = null) => { if (al || pts.length >= 2) out.push({ kind, ref, name: String(name || ''), pts, closed, ...(al ? { al } : {}) }); };
  for (const a of list(state?.alignments)) {
    let al = null; try { al = alOf ? alOf(a) : null; } catch { al = null; }
    if (al && al.ok) add('alignment', { kind: 'alignment', id: a.id }, a.name, [], false, al);
  }
  for (const f of list(state?.features)) { let P = []; try { P = ptsOf(flatten(f)); } catch { P = ptsOf(f.pts); } add('feature', { kind: 'feature', id: f.id }, f.name, P, false); }
  list(state?.surface?.breaklines).forEach((b, i) => add('breakline', { kind: 'breakline', i, name: String(b?.name || '') }, b?.name, ptsOf(b?.pts)));
  for (const d of list(state?.pads)) add('pad', { kind: 'pad', id: d.id }, d.name, ptsOf(d.pts), true);
  for (const c of list(state?.parcels)) add('parcel', { kind: 'parcel', id: c.id }, c.name, ptsOf(c.pts), true);
  for (const m of list(state?.masses)) add('mass', { kind: 'mass', id: m.id }, m.name, ptsOf(m.pts), true);
  for (const s of list(state?.sectionLines)) add('sectionLine', { kind: 'sectionLine', id: s.id }, s.name, ptsOf(s.line));
  return out;
}

/** The element a ref names in this list (a breakline by its place and name), or null. */
export function findElement(elements, ref) {
  if (!ref) return null;
  return list(elements).find((e) => e.ref.kind === ref.kind && (ref.kind === 'breakline' ? e.ref.i === ref.i && e.ref.name === ref.name : e.ref.id === ref.id)) || null;
}

function polySO(pts, closed, x, y) {
  const n = pts.length, segs = closed ? n : n - 1;
  let best = null, run = 0;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-12) continue;
    const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, raw = (x - a.x) * ux + (y - a.y) * uy, s = Math.max(0, Math.min(L, raw));
    const px = a.x + ux * s, py = a.y + uy * s, d = Math.hypot(x - px, y - py);
    if (!best || d < best.dist - 1e-12) best = { sta: run + s, off: (x - px) * uy - (y - py) * ux, x: px, y: py, dist: d, outside: !closed && ((i === 0 && raw < -1e-9) || (i === segs - 1 && raw > L + 1e-9)) };
    run += L;
  }
  return best;
}

export function stationOffset(el, x, y) {
  if (!el || !fin(x) || !fin(y)) return null;
  if (el.al) { const so = el.al.stationOffset(x, y); return so ? { sta: so.sta, off: so.off, x: so.x, y: so.y, outside: !!so.outside, dist: so.dist } : null; }
  return el.pts.length >= 2 ? polySO(el.pts, el.closed, x, y) : null;
}

export function nearestElement(elements, p, tol = Infinity) {
  let best = null;
  for (const el of list(elements)) { const so = stationOffset(el, p.x, p.y); if (so && so.dist <= tol && (!best || so.dist < best.d)) best = { el, d: so.dist }; }
  return best;
}

// ------------------------------------------------------------------ labels
const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
const num = (v, lo, hi, d) => (fin(v) && v >= lo && v <= hi ? v : d);
const coord = (v) => fin(v) && Math.abs(v) < 1e10;
const REF_KINDS = ['alignment', 'feature', 'breakline', 'pad', 'parcel', 'mass', 'sectionLine'];

export function cleanLabels(raw, id = (v, pre) => (/^[a-z]+\d+$/.test(String(v)) ? String(v) : pre + '0')) {
  const out = [];
  for (const l of list(raw).slice(0, MAX_LABELS)) {
    if (!l || !KINDS.includes(l.kind) || !coord(l.x) || !coord(l.y)) continue;
    const s = l.show && typeof l.show === 'object' ? l.show : {};
    const c = { id: id(l.id, 'lb'), kind: l.kind, x: l.x, y: l.y, show: { n: s.n !== false, e: s.e !== false, z: s.z !== false }, dec: Math.round(num(l.dec, 0, 4, 2)), mm: num(l.mm, 1, 6, 2) };
    if (coord(l.z)) c.z = l.z;
    if (l.kind === 'slope') {
      if (!coord(l.x2) || !coord(l.y2) || Math.hypot(l.x2 - l.x, l.y2 - l.y) < 1e-9) continue;
      c.x2 = l.x2; c.y2 = l.y2; if (coord(l.z2)) c.z2 = l.z2;
    }
    if (l.kind === 'curve') {
      if (!coord(l.x2) || !coord(l.y2) || !coord(l.cx) || !coord(l.cy) || !fin(l.r) || !(l.r > 0) || l.r > 1e9) continue;
      c.x2 = l.x2; c.y2 = l.y2; c.cx = l.cx; c.cy = l.cy; c.r = l.r; c.turn = l.turn < 0 ? -1 : 1; c.mode = l.mode === 'azimuth' ? 'azimuth' : 'bearing';
      c.fields = cleanFields(l.fields, 'curve') || DEFAULT_CURVE_FIELDS.slice();
      if (l.flip === true) c.flip = true;
      const r = l.ref && typeof l.ref === 'object' ? l.ref : null;
      if (r && REF_KINDS.includes(r.kind)) { c.ref = r.kind === 'breakline' ? { kind: r.kind, i: Math.max(0, Math.floor(num(r.i, 0, 1e6, 0))), name: cleanName(r.name) } : { kind: r.kind, id: cleanName(r.id) }; c.seg = Math.max(0, Math.floor(num(l.seg, 0, 1e6, 0))); }
    }
    if (l.kind === 'bearing') {
      const fl = cleanFields(l.fields, 'line'); if (fl && fl.length) c.fields = fl;
      if (l.flip === true) c.flip = true;
      if (!coord(l.x2) || !coord(l.y2) || Math.hypot(l.x2 - l.x, l.y2 - l.y) < 1e-9) continue;
      c.x2 = l.x2; c.y2 = l.y2; c.mode = l.mode === 'azimuth' ? 'azimuth' : 'bearing'; c.dist = l.dist !== false;
      const r = l.ref && typeof l.ref === 'object' ? l.ref : null;
      if (r && REF_KINDS.includes(r.kind)) { c.ref = r.kind === 'breakline' ? { kind: r.kind, i: Math.max(0, Math.floor(num(r.i, 0, 1e6, 0))), name: cleanName(r.name) } : { kind: r.kind, id: cleanName(r.id) }; c.seg = Math.max(0, Math.floor(num(l.seg, 0, 1e6, 0))); }
    }
    if (l.kind === 'soe') {
      const r = l.ref && typeof l.ref === 'object' ? l.ref : null;
      if (r && REF_KINDS.includes(r.kind)) c.ref = r.kind === 'breakline' ? { kind: r.kind, i: Math.max(0, Math.floor(num(r.i, 0, 1e6, 0))), name: cleanName(r.name) } : { kind: r.kind, id: cleanName(r.id) };
      if (fin(l.sta)) c.sta = l.sta;
      if (fin(l.off)) c.off = l.off;
    }
    out.push(c);
  }
  return out.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
}


// ------------------------------------------------------------------ the straight pieces of a line (bearing labels)
const xy = (p) => ({ x: p.x, y: p.y });
const rawPts = (state, ref) => {
  const by = (L) => list(L).find((o) => o && o.id === ref.id);
  switch (ref.kind) {
    case 'feature': { const f = by(state?.features); return f ? { pts: list(f.pts), closed: !!f.closed } : null; }
    case 'pad': { const f = by(state?.pads); return f ? { pts: list(f.pts), closed: true } : null; }
    case 'parcel': { const f = by(state?.parcels); return f ? { pts: list(f.pts), closed: true } : null; }
    case 'mass': { const f = by(state?.masses); return f ? { pts: list(f.pts), closed: true } : null; }
    case 'sectionLine': { const f = by(state?.sectionLines); return f ? { pts: list(f.line), closed: false } : null; }
    case 'breakline': { const b = list(state?.surface?.breaklines)[ref.i]; return b && String(b.name || '') === String(ref.name || '') ? { pts: list(b.pts), closed: false } : null; }
    default: return null;
  }
};
/** The straight piece `seg` of a line as { a, b } now, or null (the line or piece is gone, or the piece is a curve). */
export function segmentOf(state, ref, seg, alOf = null) {
  if (!ref || !Number.isInteger(seg) || seg < 0) return null;
  if (ref.kind === 'alignment') {
    const a = list(state?.alignments).find((o) => o.id === ref.id);
    let al = null; try { al = a && alOf ? alOf(a) : null; } catch { al = null; }
    const lines = al && al.ok ? list(al.elements).filter((e) => e.type === 'line') : [];
    const e = lines[seg];
    return e && coord(e.p0?.x) && coord(e.p1?.x) ? { a: xy(e.p0), b: xy(e.p1) } : null;
  }
  const r = rawPts(state, ref);
  if (!r) return null;
  const n = r.pts.length, m = r.closed ? n : n - 1;
  if (seg >= m) return null;
  const p = r.pts[seg], q = r.pts[(seg + 1) % n];
  if (!p || !q || !coord(p.x) || !coord(p.y) || !coord(q.x) || !coord(q.y) || p.b) return null;
  return Math.hypot(q.x - p.x, q.y - p.y) < 1e-9 ? null : { a: xy(p), b: xy(q) };
}
/** Every straight piece of every line, for picking: [{ ref, kind, name, seg, a, b }]. */
export function straightPieces(state, alOf = null) {
  const out = [];
  const add = (kind, ref, name, count) => { for (let i = 0; i < count; i++) { const s = segmentOf(state, ref, i, alOf); if (s) out.push({ ref, kind, name: String(name || ''), seg: i, ...s }); } };
  for (const a of list(state?.alignments)) { let al = null; try { al = alOf ? alOf(a) : null; } catch { al = null; } if (al && al.ok) add('alignment', { kind: 'alignment', id: a.id }, a.name, list(al.elements).filter((e) => e.type === 'line').length); }
  for (const f of list(state?.features)) add('feature', { kind: 'feature', id: f.id }, f.name, list(f.pts).length);
  list(state?.surface?.breaklines).forEach((b, i) => add('breakline', { kind: 'breakline', i, name: String(b?.name || '') }, b?.name, list(b?.pts).length));
  for (const d of list(state?.pads)) add('pad', { kind: 'pad', id: d.id }, d.name, list(d.pts).length);
  for (const c of list(state?.parcels)) add('parcel', { kind: 'parcel', id: c.id }, c.name, list(c.pts).length);
  for (const m of list(state?.masses)) add('mass', { kind: 'mass', id: m.id }, m.name, list(m.pts).length);
  for (const s of list(state?.sectionLines)) add('sectionLine', { kind: 'sectionLine', id: s.id }, s.name, list(s.line).length);
  return out;
}
/** The piece the point is nearest to (within tol), or null. */
export function nearestPiece(pieces, p, tol = Infinity) {
  let best = null;
  for (const s of list(pieces)) {
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L2 = dx * dx + dy * dy, u = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / L2));
    const d = Math.hypot(p.x - s.a.x - dx * u, p.y - s.a.y - dy * u);
    if (d <= tol && (!best || d < best.d - 1e-12)) best = { piece: s, d };
  }
  return best;
}

/** The circular piece `seg` of a line as { a, b, c, r, turn, delta } now, or null. Alignment: the seg-th ARC element (a spiral is not one). */
export function curveOf(state, ref, seg, alOf = null) {
  if (!ref || !Number.isInteger(seg) || seg < 0) return null;
  if (ref.kind === 'alignment') {
    const a = list(state?.alignments).find((o) => o.id === ref.id);
    let al = null; try { al = a && alOf ? alOf(a) : null; } catch { al = null; }
    const e = al && al.ok ? list(al.elements).filter((x) => x.type === 'arc')[seg] : null;
    return e && coord(e.p0?.x) && coord(e.p1?.x) && coord(e.c?.x) && e.r > 0 && e.delta > 0 ? { a: xy(e.p0), b: xy(e.p1), c: xy(e.c), r: e.r, turn: e.ccw ? 1 : -1, delta: e.delta } : null;
  }
  const r = rawPts(state, ref);
  if (!r) return null;
  const n = r.pts.length, m = r.closed ? n : n - 1;
  if (seg >= m) return null;
  const p = r.pts[seg], q = r.pts[(seg + 1) % n];
  if (!p || !q || !coord(p.x) || !coord(p.y) || !coord(q.x) || !coord(q.y)) return null;
  const A = arcOf(p, q, p.b);
  return A ? { a: xy(p), b: xy(q), c: { x: A.cx, y: A.cy }, r: A.r, turn: A.sweep >= 0 ? 1 : -1, delta: Math.abs(A.sweep) } : null;
}
/** Every circular piece of every line, for picking: [{ ref, kind, name, seg, ...curve }]. */
export function curvePieces(state, alOf = null) {
  const out = [];
  const add = (kind, ref, name, count) => { for (let i = 0; i < count; i++) { const c = curveOf(state, ref, i, alOf); if (c) out.push({ ref, kind, name: String(name || ''), seg: i, ...c }); } };
  for (const a of list(state?.alignments)) { let al = null; try { al = alOf ? alOf(a) : null; } catch { al = null; } if (al && al.ok) add('alignment', { kind: 'alignment', id: a.id }, a.name, list(al.elements).filter((e) => e.type === 'arc').length); }
  for (const f of list(state?.features)) add('feature', { kind: 'feature', id: f.id }, f.name, list(f.pts).length);
  for (const d of list(state?.pads)) add('pad', { kind: 'pad', id: d.id }, d.name, list(d.pts).length);
  for (const c of list(state?.parcels)) add('parcel', { kind: 'parcel', id: c.id }, c.name, list(c.pts).length);
  for (const m of list(state?.masses)) add('mass', { kind: 'mass', id: m.id }, m.name, list(m.pts).length);
  return out;
}
/** The curve nearest to a point (within tol): the distance to the arc itself, or to its ends when the point lies past them. */
export function nearestCurve(pieces, p, tol = Infinity) {
  let best = null;
  const TAU = Math.PI * 2, wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
  for (const s of list(pieces)) {
    const a0 = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), ang = Math.atan2(p.y - s.c.y, p.x - s.c.x), rel = s.turn > 0 ? wrap(ang - a0) : wrap(a0 - ang);
    const d = rel <= s.delta ? Math.abs(Math.hypot(p.x - s.c.x, p.y - s.c.y) - s.r) : Math.min(Math.hypot(p.x - s.a.x, p.y - s.a.y), Math.hypot(p.x - s.b.x, p.y - s.b.y));
    if (d <= tol && (!best || d < best.d - 1e-12)) best = { piece: s, d };
  }
  return best;
}
const wrapPos = (a) => { const T = Math.PI * 2; a %= T; if (a <= 1e-12) a += T; return a; };
/** A curve label's curve now (live) or as placed. */
export function labelCurve(l, env) {
  const live = l.ref && env.curve ? env.curve(l.ref, l.seg) : null;
  if (live) return { ...live, live: true };
  const a = { x: l.x, y: l.y }, b = { x: l.x2, y: l.y2 }, c = { x: l.cx, y: l.cy }, turn = l.turn < 0 ? -1 : 1;
  const a0 = Math.atan2(a.y - c.y, a.x - c.x), a1 = Math.atan2(b.y - c.y, b.x - c.x);
  return { a, b, c, r: l.r, turn, delta: wrapPos(turn > 0 ? a1 - a0 : a0 - a1), live: false };
}

/** A bearing label's piece now: the line's own when it can be found (live), else as placed. */
export function labelSegment(l, env) {
  const s = l.ref && env.segment ? env.segment(l.ref, l.seg) : null;
  return s ? { a: s.a, b: s.b, live: true } : { a: { x: l.x, y: l.y }, b: { x: l.x2, y: l.y2 }, live: false };
}
const bearingOpts = (l, env, U) => ({ mode: l.mode === 'azimuth' ? 'azimuth' : 'bearing', dist: l.dist !== false, fmt: env.angleFmt || 'dms', dec: l.dec ?? 2, units: U });

const zHere = (l, env, x, y, own) => (fin(own) ? own : (() => { try { const v = env.zAt ? env.zAt(x, y) : null; return fin(v) ? v : null; } catch { return null; } })());

/** A label's station and offset now (its line as it is), or as placed when the line is gone. */
export function labelStation(l, env) {
  const el = l.ref && env.resolve ? env.resolve(l.ref) : null, so = el ? stationOffset(el, l.x, l.y) : null;
  if (so) return { sta: so.sta, off: so.off, live: true };
  return fin(l.sta) ? { sta: l.sta, off: fin(l.off) ? l.off : 0, live: false } : null;
}

export function labelLines(l, env = {}) {
  const U = env.units === 'm' ? 'm' : 'ft', d = l.dec ?? 2;
  if (l.kind === 'curve') { const g = labelCurve(l, env), f = curveFacts(g); return f ? curveLines(f, { fields: l.fields || DEFAULT_CURVE_FIELDS, mode: l.mode, fmt: env.angleFmt || 'dms', dec: l.dec ?? 2, units: U }) : []; }
  if (l.kind === 'bearing') {
    const g = labelSegment(l, env);
    if (l.fields) return lineLines(g.a, g.b, { fields: l.fields, mode: l.mode === 'azimuth' ? 'azimuth' : 'bearing', fmt: env.angleFmt || 'dms', dec: l.dec ?? 2, units: U });
    return [lineLabelText(g.a, g.b, bearingOpts(l, env, U))];
  }
  if (l.kind === 'point') {
    const z = zHere(l, env, l.x, l.y, l.z), out = [];
    if (l.show.n) out.push(t('mt.lb.n', { v: fixed(l.y, d) }));
    if (l.show.e) out.push(t('mt.lb.e', { v: fixed(l.x, d) }));
    if (l.show.z) out.push(z === null ? t('mt.lb.z.none') : t('mt.lb.z', { v: fixed(z, d) }));
    return out;
  }
  if (l.kind === 'soe') {
    const so = labelStation(l, env), out = [];
    if (!so) return [t('mt.lb.noline')];
    out.push(t('mt.lb.sta', { v: formatStation(so.sta, U, d) }));
    out.push(t(so.off >= 0 ? 'mt.lb.off.r' : 'mt.lb.off.l', { v: fixed(Math.abs(so.off), d) }));
    if (l.show.z) { const z = zHere(l, env, l.x, l.y, l.z); out.push(z === null ? t('mt.lb.z.none') : t('mt.lb.z', { v: fixed(z, d) })); }
    return out;
  }
  const m = twoPoint({ x: l.x, y: l.y, z: zHere(l, env, l.x, l.y, l.z) }, { x: l.x2, y: l.y2, z: zHere(l, env, l.x2, l.y2, l.z2) });
  if (!m || m.grade === null) return [t('mt.lb.slope.none')];
  return [t('mt.lb.slope', { g: fixed(Math.abs(m.grade), d), r: ratioText(m.ratio, Math.min(d, 1)) })];
}

/** The labels as plan items: a small cross at each labelled point, the text beside it; a slope label's arrow points downhill. */
export function labelItems(labels, env = {}, mmPerUnit = 1) {
  const u = 1 / (mmPerUnit > 0 ? mmPerUnit : 1), items = [], L = LAYER;
  const cross = (x, y, s) => { items.push({ layer: L, kind: 'poly', pts: [{ x: x - s, y: y - s }, { x: x + s, y: y + s }], closed: false }, { layer: L, kind: 'poly', pts: [{ x: x - s, y: y + s }, { x: x + s, y: y - s }], closed: false }); };
  for (const l of list(labels)) {
    const mm = l.mm || 2, lines = labelLines(l, env);
    if (l.kind === 'slope') {
      const m = twoPoint({ x: l.x, y: l.y, z: zHere(l, env, l.x, l.y, l.z) }, { x: l.x2, y: l.y2, z: zHere(l, env, l.x2, l.y2, l.z2) });
      if (!m) continue;
      cross(l.x, l.y, 0.8 * u); cross(l.x2, l.y2, 0.8 * u);
      items.push({ layer: L, kind: 'poly', pts: [{ x: l.x, y: l.y }, { x: l.x2, y: l.y2 }], closed: false });
      const down = m.dz !== null && m.dz > 0 ? m.dir + Math.PI : m.dir;   // the arrow points the way water runs
      const cx = (l.x + l.x2) / 2, cy = (l.y + l.y2) / 2, ux = Math.cos(down), uy = Math.sin(down), half = 4 * u;
      if (m.dz !== null && Math.abs(m.dz) > 1e-12) {
        const tip = { x: cx + ux * half, y: cy + uy * half }, hx = Math.cos(down + Math.PI * 0.85) * 1.6 * u, hy = Math.sin(down + Math.PI * 0.85) * 1.6 * u, kx = Math.cos(down - Math.PI * 0.85) * 1.6 * u, ky = Math.sin(down - Math.PI * 0.85) * 1.6 * u;
        items.push({ layer: L, kind: 'poly', pts: [{ x: tip.x + hx, y: tip.y + hy }, tip, { x: tip.x + kx, y: tip.y + ky }], closed: false });
      }
      let rot = m.dir; if (rot > Math.PI / 2) rot -= Math.PI; if (rot < -Math.PI / 2) rot += Math.PI;   // upright
      const nx = -Math.sin(rot), ny = Math.cos(rot);
      items.push({ layer: L, kind: 'text', x: cx + nx * 1.2 * u, y: cy + ny * 1.2 * u, rot, mm, align: 'center', text: lines[0], mask: true });
      continue;
    }
    if (l.kind === 'curve' || (l.kind === 'bearing' && l.fields)) {   // a stacked block, one field to a line, on the convex side (or the flip side)
      let mid, along, out;
      if (l.kind === 'curve') { const g = labelCurve(l, env), f = curveFacts(g); if (!f) continue; mid = f.mid; along = f.am + g.turn * Math.PI / 2; out = f.am; }
      else { const g = labelSegment(l, env); mid = { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 }; along = Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x); out = along + Math.PI / 2; }
      const sp = stackPlacement(mid, along, out, lines.length, { base: (mm * 0.7 + 0.5) * u, step: mm * 1.5 * u, flip: !!l.flip });
      lines.forEach((text, i) => items.push({ layer: L, kind: 'text', x: sp.pos[i].x, y: sp.pos[i].y, rot: sp.rot, mm, align: 'center', middle: true, text, mask: false }));
      continue;
    }
    if (l.kind === 'bearing') {
      const g = labelSegment(l, env), pl = linePlacement(g.a, g.b, (mm * 0.7 + 0.5) * u * (l.flip ? -1 : 1));
      items.push({ layer: L, kind: 'text', x: pl.x, y: pl.y, rot: pl.rot, mm, align: 'center', middle: true, text: lines[0], mask: false });
      continue;
    }
    if (!lines.length) continue;
    cross(l.x, l.y, 0.8 * u);
    const step = mm * 1.6 * u, x = l.x + 1.6 * u, top = l.y + 1.2 * u + (lines.length - 1) * step;
    lines.forEach((text, i) => items.push({ layer: L, kind: 'text', x, y: top - i * step, rot: 0, mm, align: 'left', text, mask: true }));
  }
  return items;
}
