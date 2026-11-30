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
 * label = { id 'lb<n>', kind 'soe' | 'point' | 'slope', x, y, z? (an elevation it snapped to), show: { n, e, z }, dec (0-4), mm (paper height),
 *           soe: ref { kind, id | i, name }, sta, off (as placed: kept when the line is gone); slope: x2, y2, z2? }
 * The station, offset and elevation of a label are worked out again whenever the plan is drawn, so a label follows its line and the surface;
 * an elevation it snapped to (a survey point, a feature line) stays.
 */
import { t } from './i18n.js';
import { formatStation, fixed, bearing } from './units.js';
import { flatten } from './featureline.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const list = (v) => (Array.isArray(v) ? v : []);
export const LAYER = 'C-ANNO-LABL';
export const KINDS = ['soe', 'point', 'slope'];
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
    if (l.kind === 'soe') {
      const r = l.ref && typeof l.ref === 'object' ? l.ref : null;
      if (r && ['alignment', 'feature', 'breakline', 'pad', 'parcel', 'mass', 'sectionLine'].includes(r.kind)) c.ref = r.kind === 'breakline' ? { kind: r.kind, i: Math.max(0, Math.floor(num(r.i, 0, 1e6, 0))), name: cleanName(r.name) } : { kind: r.kind, id: cleanName(r.id) };
      if (fin(l.sta)) c.sta = l.sta;
      if (fin(l.off)) c.off = l.off;
    }
    out.push(c);
  }
  return out.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
}

const zHere = (l, env, x, y, own) => (fin(own) ? own : (() => { try { const v = env.zAt ? env.zAt(x, y) : null; return fin(v) ? v : null; } catch { return null; } })());

/** A label's station and offset now (its line as it is), or as placed when the line is gone. */
export function labelStation(l, env) {
  const el = l.ref && env.resolve ? env.resolve(l.ref) : null, so = el ? stationOffset(el, l.x, l.y) : null;
  if (so) return { sta: so.sta, off: so.off, live: true };
  return fin(l.sta) ? { sta: l.sta, off: fin(l.off) ? l.off : 0, live: false } : null;
}

export function labelLines(l, env = {}) {
  const U = env.units === 'm' ? 'm' : 'ft', d = l.dec ?? 2;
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
    if (!lines.length) continue;
    cross(l.x, l.y, 0.8 * u);
    const step = mm * 1.6 * u, x = l.x + 1.6 * u, top = l.y + 1.2 * u + (lines.length - 1) * step;
    lines.forEach((text, i) => items.push({ layer: L, kind: 'text', x, y: top - i * step, rot: 0, mm, align: 'left', text, mask: true }));
  }
  return items;
}
