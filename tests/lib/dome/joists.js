/* SPDX-License-Identifier: Apache-2.0 */
/**
 * joists.js — the joists of a framed floor, counted (0.12 DOME.30, lane draw). Host-free, millimetres.
 *
 * The same layout BimCraft's own framed floors use (public_html/assets/apps/bimcraft/dev/floor-frame.js `layout`): centre lines at `spacing`, the first
 * with its side against the low edge and one more against the far edge, each cut at the outline and at holes. The dome counts its framed floors
 * here so every host gets the figures (BimCraft writes the joists itself from its own copy; bin/test-dome-draw.mjs holds the two to the same answer).
 * The starting figures are OURS, "not from a standard": the person types over each.
 */
const IN = 25.4;
/** Starting figures: spacing 16 in (400 mm in a metric design), joist width 1.5 in (38 mm), sheathing 0.75 in (18 mm). */
export const FRAMED_START = (units) => (units === 'imperial' ? { spacing: 16 * IN, width: 1.5 * IN, sheathing: 0.75 * IN } : { spacing: 400, width: 38, sheathing: 18 });
export const MIN_SPACING = 100, MAX_JOISTS = 600;

/** The pieces of the line through `o` with direction (c, s) inside `rings` (even-odd). [[t0, t1]…]. */
function clipLine(o, c, s, rings) {
  const ts = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ax = a[0] - o[0], ay = a[1] - o[1], bx = b[0] - o[0], by = b[1] - o[1];
      const da = -s * ax + c * ay, db = -s * bx + c * by;
      if ((da > 0) === (db > 0)) continue;
      const k = da / (da - db);
      ts.push(c * (ax + k * (bx - ax)) + s * (ay + k * (by - ay)));
    }
  }
  ts.sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 1) out.push([ts[i], ts[i + 1]]);
  return out;
}
/** → { count, length (mm, centre lines), capped, sheathingArea (mm²) } for an outline, its holes and { spacing, width, direction (degrees) }. */
export function joistLayout(poly, holes, { spacing, width, direction = 0 }) {
  const ring = (r) => Math.abs(r.reduce((m, p, i) => { const q = r[(i + 1) % r.length]; return m + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const sheathingArea = ring(poly) - (holes || []).reduce((m, h) => m + ring(h), 0);
  if (!poly || poly.length < 3 || !(spacing >= MIN_SPACING)) return { count: 0, length: 0, capped: false, sheathingArea };
  const a = (direction * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), rings = [poly, ...(holes || [])];
  let lo = Infinity, hi = -Infinity;
  for (const p of poly) { const u = -s * p[0] + c * p[1]; lo = Math.min(lo, u); hi = Math.max(hi, u); }
  const half = width / 2, first = lo + half, last = hi - half, offs = [];
  if (last >= first) { for (let u = first; u <= last + 1e-6; u += spacing) offs.push(u); if (last - offs[offs.length - 1] > 1) offs.push(last); } else offs.push((lo + hi) / 2);
  let count = 0, length = 0, capped = false;
  for (const u of offs) {
    const o = [-s * u, c * u];
    for (const [t0, t1] of clipLine(o, c, s, rings)) { if (count >= MAX_JOISTS) { capped = true; break; } count++; length += t1 - t0; }
    if (capped) break;
  }
  return { count, length, capped, sheathingArea };
}
