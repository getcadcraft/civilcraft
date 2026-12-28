/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lamp-photometry.js — MW.394: a lamp's brightness as lumens (what the lamp gives out) or as lux at a distance on its axis (what lands on a
 * surface facing it). No DOM. Textbook photometry, our own working:
 *
 *   point  lamp: intensity I = lm / 4π (candela), lux = I / d²              → lm = 4π · lx · d²
 *   spot   lamp: the light fills a cone of full angle a: solid angle Ω = 2π (1 − cos(a/2)), I = lm / Ω   → lm = Ω · lx · d²
 *   area   panel (approximation): a flat glowing panel that sends I(θ) = I0·cosθ, so lm = π · I0, I0 = lx · d² → lm = π · lx · d².
 *          Good when the distance is a few times the panel's size; closer than that the lux is lower than shown.
 *
 *   lampLux(lamp, d = 1)          → lux on axis at d metres (lamp = {kind, lumens, angle})
 *   lampLumens(lamp, lux, d = 1)  → lumens that give that lux (rounded to a whole lumen)
 *   sunLevelLux(altitudeDeg)      → clear-sky lux on level ground for a sun at that height (0 when it is down); an estimate
 */
const RAD = Math.PI / 180;

/** The solid angle (steradians) a lamp's light is spread over. */
export function lampSolidAngle(lamp) {
  if (lamp && lamp.kind === 'spot') { const a = Math.min(170, Math.max(5, Number(lamp.angle) || 60)); return 2 * Math.PI * (1 - Math.cos((a * RAD) / 2)); }
  if (lamp && lamp.kind === 'area') return Math.PI;   // a Lambertian panel: flux = π × the intensity straight out
  return 4 * Math.PI;
}
export function lampLux(lamp, d = 1) {
  const dist = Number(d);
  if (!lamp || !(dist > 0) || !(lamp.lumens > 0)) return 0;
  return lamp.lumens / lampSolidAngle(lamp) / (dist * dist);
}
export function lampLumens(lamp, lux, d = 1) {
  const dist = Number(d), lx = Number(lux);
  if (!lamp || !(dist > 0) || !(lx > 0)) return 0;
  return Math.round(lampSolidAngle(lamp) * lx * dist * dist);
}
/** Lux on level ground from a clear sky: the sun's beam (thinned by the air it crosses, Kasten–Young air mass) plus the sky's own light. */
export function sunLevelLux(altitudeDeg) {
  const h = Number(altitudeDeg);
  if (!(h > 0)) return 0;
  const s = Math.sin(h * RAD);
  const m = 1 / (s + 0.50572 * Math.pow(h + 6.07995, -1.6364));
  const direct = 127500 * Math.pow(0.72, m) * s, sky = 11000 * Math.sqrt(s);
  return Math.round((direct + sky) / 100) * 100;
}
