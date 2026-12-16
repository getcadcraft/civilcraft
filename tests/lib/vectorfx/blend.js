/* SPDX-License-Identifier: Apache-2.0 */
/**
 * blend.js — blend modes for any drawing app (lib/vectorfx, VX.6). Pure data: no DOM, no app objects.
 *
 * The sixteen modes are the canvas `globalCompositeOperation` blend set, the CSS `mix-blend-mode` set and the PDF /BM set, under the
 * same names ('normal' is the default and is never stored). An object keeps its mode as extended data under the CadCraft APPID
 * CADCRAFT_BLEND: e.xd.CADCRAFT_BLEND = [[1000, 'multiply']] (or [[1000, 'ByBlock']]: the block reference's mode). A layer keeps it as
 * `layer.bm`. No entry = by layer (and a layer with none = normal).
 *
 *   BLEND_MODES                 ['normal', 'multiply', …]  (normal first)
 *   cleanMode(v)                → a mode name ('multiply', 'color-dodge', …) | null for normal / not a mode. Accepts 'Color Dodge', 'colordodge'.
 *   blendOf(e)                  → 'multiply' | … | 'ByBlock' | null (null = by layer)
 *   withBlend(e, mode)          → a copy of the object with the mode set (null / 'normal' takes it away; 'ByBlock' allowed)
 *   pdfName(mode) · cssName(mode) · canvasOp(mode)
 *   effective(objMode, layerMode, blockMode) → the mode that draws: the object's, else (ByBlock) the block's, else the layer's
 */
export const BLEND_APP = 'CADCRAFT_BLEND';
export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
const SET = new Set(BLEND_MODES);
const PDF = { 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight' };

/** A mode name in its one spelling, or null for normal and for anything that is not a mode. */
export function cleanMode(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(/[\s_]+/g, '-');
  const k = SET.has(s) ? s : BLEND_MODES.find((m) => m.replace(/-/g, '') === s.replace(/-/g, ''));
  return k && k !== 'normal' ? k : null;
}
export const BY_BLOCK = 'ByBlock';

/** The object's own mode: a mode name, 'ByBlock', or null (by layer). */
export function blendOf(e) {
  const rows = e && e.xd && e.xd[BLEND_APP];
  if (!Array.isArray(rows)) return null;
  for (const r of rows) {
    if (!Array.isArray(r) || r[0] !== 1000 || typeof r[1] !== 'string') continue;
    if (r[1] === BY_BLOCK) return BY_BLOCK;
    const m = cleanMode(r[1]);
    if (m) return m;
  }
  return null;
}
/** A copy of the object with `mode` set; null or 'normal' takes the data away (an object that said "normal" over a layer's mode is not kept: use the layer). */
export function withBlend(e, mode) {
  const m = mode === BY_BLOCK ? BY_BLOCK : cleanMode(mode);
  const xd = { ...(e.xd || {}) };
  if (m) xd[BLEND_APP] = [[1000, m]]; else delete xd[BLEND_APP];
  const o = { ...e };
  if (Object.keys(xd).length) o.xd = xd; else delete o.xd;
  return o;
}
export const pdfName = (mode) => { const m = cleanMode(mode); return m ? PDF[m] || m[0].toUpperCase() + m.slice(1) : 'Normal'; };
export const cssName = (mode) => cleanMode(mode) || 'normal';
export const canvasOp = (mode) => cleanMode(mode) || 'source-over';
/** The mode that draws an object: its own, else — 'ByBlock' — the reference's, else its layer's; null = normal. */
export function effective(objMode, layerMode, blockMode) {
  if (objMode === BY_BLOCK) return cleanMode(blockMode);
  return cleanMode(objMode) || cleanMode(layerMode);
}
