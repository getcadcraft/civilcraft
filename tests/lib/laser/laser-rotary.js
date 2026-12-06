/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-rotary.js — a rotary attachment on a laser (MW.103). DOM-free; imports laser-model.js only.
 * The attachment is plugged in where one axis motor was; the controller is told travel on that axis, the work turns. With the surface
 * travel s along the turning direction, the controller must be sent s × k, k = mmPerTurn / (π × d) (laser-model.js rotaryScale).
 * A move with surface parts a (fixed axis) and b (turning axis) at the typed speed F is written with b × k and the speed
 * F × sqrt(a² + (b k)²) / sqrt(a² + b²), so the speed on the surface stays F.
 *
 *   rotaryMove(machine, from, to, feed) → { x, y, feed }      from, to = surface points { x, y }; x, y = what the file says; the turning-axis
 *                                                             value is the surface value × k (positions, not only steps)
 *   rotaryStats(machine, bounds) → { k, circumference, covered, degrees, wraps }
 *   mmPerTurnFromTest(sent, degrees) → sent × 360 / degrees   (the helper: a test move sent, the angle it turned)
 */
import { rotaryScale, rotaryCircumference } from './laser-model.js';

export function rotaryMove(machine, from, to, feed) {
  const k = rotaryScale(machine), r = machine.rotary;
  if (!r || k === 1) return { x: to.x, y: to.y, feed };
  const turnX = r.axis === 'x';
  const a = turnX ? to.y - from.y : to.x - from.x, b = turnX ? to.x - from.x : to.y - from.y;
  const surf = Math.hypot(a, b);
  const f = surf > 0 ? feed * Math.hypot(a, b * k) / surf : feed;
  return turnX ? { x: to.x * k, y: to.y, feed: f } : { x: to.x, y: to.y * k, feed: f };
}

export function rotaryStats(machine, bounds) {
  const k = rotaryScale(machine), r = machine.rotary, circ = rotaryCircumference(machine);
  if (!r || !bounds) return { k, circumference: circ, covered: 0, degrees: 0, wraps: false };
  const covered = r.axis === 'x' ? bounds.x1 - bounds.x0 : bounds.y1 - bounds.y0;
  return { k, circumference: circ, covered, degrees: circ > 0 ? covered / circ * 360 : 0, wraps: circ > 0 && covered > circ + 1e-9 };
}

export const mmPerTurnFromTest = (sent, degrees) => (degrees > 0 ? sent * 360 / degrees : 0);
