/* SPDX-License-Identifier: Apache-2.0 */
/**
 * handlecolor.js: the color of a selected object's grips and outline (0.15 VX.3, owner 2026-12-15). DOM-free.
 *
 *   contrast(a, b)                     → the WCAG contrast ratio of two CSS colors (#rgb, #rrggbb, rgb(), rgba()); 0 when one cannot be read
 *   handleColor(paint, bg, fallback)   → paint when it shows on bg with a ratio of at least MIN_CONTRAST, else fallback
 *   handleMode(on)                     → 'layer' | 'default' for the global setting (Settings > Global, handlesLayer: on unless it is false)
 *
 * 'layer' (the default, owner 2026-12-15) takes each object's layer color; 'default' is the classic one grip color.
 */
export const MIN_CONTRAST = 3;

let probe = null;
/** Any other CSS color (color-mix(), oklch(), a named color, hsl) read through a 1 x 1 canvas; null where there is no canvas (Node). */
function viaCanvas(s) {
  try {
    probe ||= (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('2d', { willReadFrequently: true });
    probe.canvas.width = 1; probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#010203'; probe.fillStyle = s;   // an unreadable value leaves the first one: told apart below
    const first = probe.fillStyle; probe.fillStyle = '#040506'; probe.fillStyle = s;
    if (first !== probe.fillStyle) return null;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    return d[3] ? [d[0], d[1], d[2]] : null;
  } catch (e) { return null; }
}
function rgbOf(c) {
  const s = String(c || '').trim();
  const fast = rgbFast(s);
  return fast || (s ? viaCanvas(s) : null);
}
function rgbFast(s) {
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
  m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (m) return [m[1], m[2], m[3]].map(Number);
  return null;
}
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };

export function contrast(a, b) {
  const x = rgbOf(a), y = rgbOf(b);
  if (!x || !y) return 0;
  const l1 = lum(x), l2 = lum(y);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function handleColor(paint, bg, fallback) {
  return contrast(paint, bg) >= MIN_CONTRAST ? paint : fallback;
}

export const handleMode = (on) => (on === false ? 'default' : 'layer');
