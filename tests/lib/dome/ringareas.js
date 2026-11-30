/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ringareas.js: raised and sunk areas on a RING-shaped dome, whole or with an opening (0.12 DOME.34, lane ring). Host-free; millimetres; plain data in and out.
 *
 * A ring's floor is a band: between the inside faces of the outer and the inner wall (a whole ring: an annulus; a ring with an opening: the C-shaped outline of
 * rampsroom.js `part.floorOutline`). A raised or sunk area is a typed rectangle; what is built is the part of it on the band, clipped by the walls (kept `margin` clear).
 * The rectangle is cut where a function of the point turns negative (planclip.js `clipRegion`: the crossings are found by bisection on the sides of triangles, so a wall
 * line is followed to a fraction of a millimetre and the rectangle's own corners stay exact). The band at the top of the area is narrower than at its foot (the tube's
 * walls lean in), so the function is the smaller of its values at every level given.
 */
import { clipRegion, signedArea, pointIn } from './planclip.js';

const TAU = 2 * Math.PI;

const distSeg = (x, y, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
};
/** Signed distance inside a closed loop: + inside, - outside. */
export const signedDistIn = (loop, x, y) => {
  let m = Infinity;
  for (let i = 0; i < loop.length; i++) { const d = distSeg(x, y, loop[i], loop[(i + 1) % loop.length]); if (d < m) m = d; }
  return pointIn(loop, x, y) ? m : -m;
};

/** The band's margin function at one level: how far a point is inside the floor band (negative = on a wall or outside). */
export function bandMargin(room, z) {
  if (room.part && typeof room.loop === 'function') { const loop = room.loop(z); return (x, y) => signedDistIn(loop, x, y); }
  const rO = room.rOut(z), rI = room.rIn(z);
  return (x, y) => { const r = Math.hypot(x, y); return Math.min(rO - r, r - rI); };
}

/**
 * The band's outline as ONE closed loop for the host code that wants a loop (distance to a wall, "is this point on the floor"): a ring with an opening: its C outline;
 * a whole ring: the outer circle and the courtyard circle joined by a zero-width bridge at `bridgeAt` (radians), so even-odd tests and distances work unchanged.
 */
export function bandLoop(room, z, bridgeAt = Math.PI) {
  if (room.part) return room.loop(z);
  const rO = room.rOut(z), rI = room.rIn(z), n = 240, out = [];
  for (let i = 0; i < n; i++) { const t = bridgeAt + (TAU * i) / n; out.push([rO * Math.cos(t), rO * Math.sin(t)]); }
  out.push([rO * Math.cos(bridgeAt), rO * Math.sin(bridgeAt)]);
  out.push([rI * Math.cos(bridgeAt), rI * Math.sin(bridgeAt)]);
  for (let i = 1; i < n; i++) { const t = bridgeAt - (TAU * i) / n; out.push([rI * Math.cos(t), rI * Math.sin(t)]); }
  out.push([rI * Math.cos(bridgeAt), rI * Math.sin(bridgeAt)]);
  return out;
}

/**
 * The part of a convex counter-clockwise rectangle `rect` that is on the ring's floor band at every level of `zs`, `margin` clear of the walls.
 * → { poly (counter-clockwise, the largest piece), pieces (how many pieces the cut gave), holes (a piece wrapping the courtyard: refused by the caller), sec (the band as one loop at the tightest level), area }.
 * poly is null when nothing is left.
 */
export function clipToBand(room, rect, zs, margin = 0, step = 250) {
  const gs = zs.map((z) => bandMargin(room, z)), g = (x, y) => { let m = Infinity; for (const f of gs) { const v = f(x, y) - margin; if (v < m) m = v; } return m; };
  const parts = clipRegion(rect, [], g, step);
  if (!parts.length) return { poly: null, pieces: 0, holes: 0, sec: null, area: 0 };
  const area = (p) => Math.abs(signedArea(p.outline)) - p.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);
  parts.sort((a, b) => area(b) - area(a));
  const best = parts[0], poly = signedArea(best.outline) < 0 ? best.outline.slice().reverse() : best.outline;
  const zTight = zs.length > 1 ? zs.reduce((a, z) => (Math.abs(room.rOut(z) - room.rIn(z)) < Math.abs(room.rOut(a) - room.rIn(a)) ? z : a), zs[0]) : zs[0];
  const cx = rect.reduce((s, p) => s + p[0], 0) / rect.length, cy = rect.reduce((s, p) => s + p[1], 0) / rect.length;
  return { poly, pieces: parts.length, holes: best.holes.length, sec: bandLoop(room, zTight, Math.atan2(-cy, -cx)), area: area(best) };
}
