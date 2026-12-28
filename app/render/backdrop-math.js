/* SPDX-License-Identifier: Apache-2.0 */
/**
 * backdrop-math.js — the arithmetic of a background picture behind the model (0.16 ORS4.44), with no imports so a Node test can read it.
 * Part of the shared Render dialog: canonical in modelcraft/dev/render/, copied by tools/render/sync.mjs; never edit a copy.
 *   coverRect(bw, bh, w, h)                 the part of a bw x bh picture that fills w x h (cropped, not stretched)
 *   composeInto(pic, back, m, s, strength)  RGBA pixels of pic laid over back by the model mask m and the ground shadow s (both 0 to 1)
 */
export const STRENGTH_DEFAULT = 0.6;

/** The part of a bw x bh picture that fills a w x h frame when scaled to cover it (centered). */
export function coverRect(bw, bh, w, h) {
  if (!(bw > 0 && bh > 0 && w > 0 && h > 0)) return { sx: 0, sy: 0, sw: Math.max(0, bw), sh: Math.max(0, bh) };
  const k = Math.max(w / bw, h / bh), sw = w / k, sh = h / k;
  return { sx: (bw - sw) / 2, sy: (bh - sh) / 2, sw, sh };
}

/** Mix pic over back: out = m * pic + (1 - m) * back * (1 - strength * s). All the arrays hold one RGBA pixel after another. */
export function composeInto(pic, back, m, s, strength = STRENGTH_DEFAULT) {
  const k = Math.min(1, Math.max(0, Number.isFinite(strength) ? strength : STRENGTH_DEFAULT));
  const out = new Uint8ClampedArray(pic.length);
  for (let i = 0, p = 0; p < pic.length; i++, p += 4) {
    const mm = m[i], dark = 1 - k * (s ? s[i] : 0), r = 1 - mm;
    out[p] = pic[p] * mm + back[p] * dark * r;
    out[p + 1] = pic[p + 1] * mm + back[p + 1] * dark * r;
    out[p + 2] = pic[p + 2] * mm + back[p + 2] * dark * r;
    out[p + 3] = 255;
  }
  return out;
}

