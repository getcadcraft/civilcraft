/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stroke.js — how an object's outline is stroked, for any drawing app (lib/vectorfx, VX.8). Pure data: no DOM, no app objects.
 *
 * An object keeps its stroke style as extended data under the CadCraft APPID CADCRAFT_STROKE: e.xd.CADCRAFT_STROKE = [[1000, 'cap=round;join=miter;miter=4;dash=4,2;offset=1']].
 * An object with none draws exactly as before (its layer's linetype, the pen's or the default caps and joins).
 *
 *   cap     'butt' | 'round' | 'square'        the ends of a line and of each dash
 *   join    'miter' | 'round' | 'bevel'        the corners
 *   miter   the miter limit, 1 to 100 (default 10)
 *   dash    [on, off, on, off, …]              drawing units, at most 16 numbers; an odd list is run twice (as SVG does); a 0 on with round caps is a dot
 *   offset  how far into the dash pattern the line starts (drawing units)
 *
 *   STROKE_APP · cleanStroke(spec) → { cap?, join?, miter?, dash?, offset? } | null     the spec an add-on gave, made safe (null = nothing worth keeping)
 *   strokeOf(e) → { cap?, join?, miter?, dash?, offset?, pat? } | null    the object's own style; `pat` = the dash as a linetype pattern ([+on, -off, …] as linetypes.js patternOf) or absent when it draws solid
 *   withStroke(e, spec) → a copy with the style set; a field of spec that is null is taken away; spec null takes the whole style away
 *   toText(style) · fromText(text)
 */
export const STROKE_APP = 'CADCRAFT_STROKE';
const CAPS = new Set(['butt', 'round', 'square']), JOINS = new Set(['miter', 'round', 'bevel']);
const MAX_DASH = 16;

/** A style made safe: only valid fields stay. null when nothing is left. */
export function cleanStroke(spec) {
  if (!spec || typeof spec !== 'object') return null;
  const o = {};
  if (CAPS.has(spec.cap)) o.cap = spec.cap;
  if (JOINS.has(spec.join)) o.join = spec.join;
  const ml = Number(spec.miter ?? spec.miterLimit);
  if (Number.isFinite(ml) && ml >= 1 && ml <= 100 && (spec.miter !== undefined || spec.miterLimit !== undefined)) o.miter = Math.round(ml * 1000) / 1000;
  if (Array.isArray(spec.dash) && spec.dash.length && spec.dash.length <= MAX_DASH && spec.dash.every((v) => Number.isFinite(v) && v >= 0) && spec.dash.some((v, i) => (i % 2 === 1 || spec.dash.length % 2 === 1) && v > 0) && spec.dash.reduce((a, b) => a + b, 0) > 0) {
    o.dash = spec.dash.map((v) => Math.round(v * 1e6) / 1e6);
    const off = Number(spec.offset ?? spec.dashOffset);
    if (Number.isFinite(off) && off !== 0 && Math.abs(off) < 1e9) o.offset = Math.round(off * 1e6) / 1e6;
  }
  return Object.keys(o).length ? o : null;
}

export function toText(s) {
  const p = [];
  if (s.cap) p.push('cap=' + s.cap);
  if (s.join) p.push('join=' + s.join);
  if (s.miter !== undefined) p.push('miter=' + s.miter);
  if (s.dash) p.push('dash=' + s.dash.join(','));
  if (s.offset !== undefined) p.push('offset=' + s.offset);
  return p.join(';');
}
export function fromText(text) {
  const o = {};
  for (const part of String(text).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i), v = part.slice(i + 1);
    if (k === 'dash') o.dash = v.split(',').map(Number);
    else if (k === 'miter' || k === 'offset') o[k] = Number(v);
    else if (k === 'cap' || k === 'join') o[k] = v;
  }
  return cleanStroke(o);
}

/** The dash as a linetype pattern in drawing units ([+on, -off, …]); null when it would draw solid. */
export function patternOfDash(dash) {
  if (!dash) return null;
  const d = dash.length % 2 ? [...dash, ...dash] : dash.slice();
  const p = [];
  for (let i = 0; i < d.length; i += 2) { p.push(d[i]); p.push(-(d[i + 1])); }
  return p.some((v) => v < 0) ? p : null;
}

export function strokeOf(e) {
  const rows = e && e.xd && e.xd[STROKE_APP];
  if (!Array.isArray(rows)) return null;
  for (const r of rows) {
    if (!Array.isArray(r) || r[0] !== 1000 || typeof r[1] !== 'string') continue;
    const s = fromText(r[1]);
    if (s) { const pat = s.dash ? patternOfDash(s.dash) : null; return pat ? { ...s, pat } : s; }
  }
  return null;
}

export function withStroke(e, spec) {
  const have = strokeOf(e) || {};
  delete have.pat;
  let next;
  if (spec === null) next = null;
  else {
    const merged = { ...have };
    for (const [k, v] of Object.entries(spec || {})) {
      const key = k === 'miterLimit' ? 'miter' : k === 'dashOffset' ? 'offset' : k;
      if (v === null) delete merged[key]; else merged[key] = v;
    }
    next = cleanStroke(merged);
  }
  const xd = { ...(e.xd || {}) };
  if (next) xd[STROKE_APP] = [[1000, toText(next)]]; else delete xd[STROKE_APP];
  const o = { ...e };
  if (Object.keys(xd).length) o.xd = xd; else delete o.xd;
  return o;
}
