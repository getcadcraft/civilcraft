/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — the thrown messages are read by the assistant program (view_render) or are programmer errors; the dialog's own words come from render.* keys. */
/**
 * ready-cams.js — the typed field of view, the ready cameras and the lights by name of the Render dialog (0.14 MW.390).
 * Shared by ModelCraft and BimCraft: canonical in modelcraft/dev/render/, copied by tools/render/sync.mjs. No DOM, no three.js.
 *
 *   FOV_MIN, FOV_MAX                      the typed field of view: 15 to 100 degrees (horizontal)
 *   fovHFromV(v, aspect) · fovVFromH(h, aspect) · clampFov(h) → {value, clamped}     degrees; the lens's own angle is vertical
 *   SIDES, SIDE_KEYS                       front, back, left, right (outside), aerial, inside
 *   sideDir(side, front)                   the unit horizontal direction from the model toward the eye for a named side
 *   readyCamera(side, box, {fovV, aspect, front, eyeHeight}) → {eye, target, fov, persp, twoPoint, name}   Z up, metres
 *   boxInView(box, cam, aspect) → bool     every corner of the box is inside the view (the tests' check)
 *   LIGHT_KEYS, lightSettings(key, settings, site) → settings    Day, Overcast, Sunset, Dusk, Night as values of the settings
 *   sunAltitude(site, hour) → degrees      the sun's height for a place, date and clock hour (no equation of time)
 *   checkViewArgs({side, light, width, height}) → {side, light, width, height}   the assistant tool's input checks
 */
import { cleanSettings, applyScene } from './looks.js';

export const FOV_MIN = 15, FOV_MAX = 100;
const RAD = Math.PI / 180;

/** Horizontal field of view (degrees) from the vertical one and the view's width / height. */
export const fovHFromV = (v, aspect = 1.5) => 2 * Math.atan(Math.tan((v * RAD) / 2) * aspect) / RAD;
/** Vertical field of view (degrees) from the horizontal one. */
export const fovVFromH = (h, aspect = 1.5) => 2 * Math.atan(Math.tan((h * RAD) / 2) / aspect) / RAD;
/** A typed angle kept to 15..100 (a number that is not one → the lower bound); `clamped` says it was moved. */
export function clampFov(h) {
  const n = Number(h);
  if (!Number.isFinite(n)) return { value: FOV_MIN, clamped: true };
  const v = Math.min(FOV_MAX, Math.max(FOV_MIN, n));
  return { value: Math.round(v * 10) / 10, clamped: v !== n };
}

/** The lens (mm, 35 mm film across) for a horizontal angle, and back. */
export const lensFromFov = (h) => 18 / Math.tan((h * RAD) / 2);
export const fovFromLens = (mm) => 2 * Math.atan(18 / mm) / RAD;
/** Scene coordinates of a Y-up app (BimCraft) ↔ the Z-up the maths here uses: (x, y, z) → (x, −z, y) and back. */
/**
 * Keep the size: a new vertical angle without the model at the target changing size. The eye moves along the line through
 * the target to distance = old distance × tan(old/2) / tan(new/2); target, up and view direction stay. In a parallel view the
 * same move leaves the shown height unchanged. → {eye, distance, why: '' | 'near' | 'far'} (why: it does not fit the limits).
 */
export function keepSizeEye(eye, target, oldFovV, newFovV, { minDist = 1e-3, maxDist = 1e6 } = {}) {
  const off = [eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]];
  const k = Math.tan((oldFovV * RAD) / 2) / Math.tan((newFovV * RAD) / 2);
  const distance = Math.hypot(...off) * k;
  const why = !(distance >= minDist) ? 'near' : !(distance <= maxDist) ? 'far' : '';
  return { eye: off.map((v, i) => target[i] + v * k), distance, why };
}
export const zUpFromYUp = (p) => [p[0], -p[2], p[1]];
export const yUpFromZUp = (p) => [p[0], p[2], -p[1]];

export const SIDE_KEYS = ['front', 'back', 'left', 'right', 'aerial', 'inside'];
export const SIDES = new Set(SIDE_KEYS);
export const LIGHT_KEYS = ['day', 'overcast', 'sunset', 'dusk', 'night'];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * The horizontal unit vector from the model toward the eye for a side. `front` = the unit [x, y] from the model toward the viewer
 * who sees its front (default −Y: the model's north is +Y and its front faces the south); right is the building's right as that
 * viewer sees it, left its left, back the far side. The aerial view comes from the front-right corner.
 */
export function sideDir(side, front = [0, -1]) {
  const f = norm([Number(front?.[0]) || 0, Number(front?.[1]) || 0, 0]);
  if (!f[0] && !f[1]) f[1] = -1;
  const r = [-f[1], f[0], 0];
  if (side === 'back') return [-f[0], -f[1], 0];
  if (side === 'right') return r;
  if (side === 'left') return [-r[0], -r[1], 0];
  if (side === 'aerial') return norm([f[0] + r[0], f[1] + r[1], 0]);
  return f;
}

/** The box's eight corners. */
export const corners = (box) => { const o = []; for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) o.push([x, y, z]); return o; };

/** Camera axes for an eye, a target and blue up: x right, y up, z toward the eye. */
function axes(eye, target) {
  const z = norm(sub(eye, target));
  let x = cross([0, 0, 1], z);
  if (Math.hypot(...x) < 1e-9) x = [1, 0, 0];
  x = norm(x);
  return { x, y: cross(z, x), z };
}

/** The distance from `target` along `dirToEye` at which every point of `pts` is inside a view with vertical angle fovV (degrees). */
export function fitDistance(pts, target, dirToEye, fovV, aspect) {
  const z = norm(dirToEye);
  let x = cross([0, 0, 1], z);
  if (Math.hypot(...x) < 1e-9) x = [1, 0, 0];
  x = norm(x);
  const y = cross(z, x), tv = Math.tan((fovV * RAD) / 2), th = tv * aspect;
  let d = 0.01;
  for (const p of pts) {
    const q = sub(p, target), px = dot(q, x), py = dot(q, y), pz = dot(q, z);
    d = Math.max(d, pz + Math.abs(px) / th, pz + Math.abs(py) / tv);
  }
  return d;
}

/**
 * The ready camera for a side of the model's box ({min, max}, Z up, metres).
 *   front / back / left / right: the eye at eyeHeight (1.6 m) above the box's floor, looking level (walls stay upright: two-point
 *     perspective), stepped back until the whole box is in the view
 *   aerial: from the front-right corner, 30 degrees down at the box's centre, stepped back until the box fits
 *   inside: the middle of the box at eye height, looking along the box's longer side, 75 degrees across
 * `fovV` (vertical, degrees) is kept for the outside views; inside sets its own.
 */
export function readyCamera(side, box, { fovV = 35, aspect = 1.5, front = [0, -1], eyeHeight = 1.6 } = {}) {
  if (!SIDES.has(side)) throw new Error('Unknown side ' + JSON.stringify(side) + '. Sides: ' + SIDE_KEYS.join(', ') + '.');
  const lo = box.min, hi = box.max, c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], pts = corners(box);
  const name = side;
  if (side === 'inside') {
    const fv = fovVFromH(75, aspect), h = hi[2] - lo[2], ez = lo[2] + Math.min(eyeHeight, Math.max(h * 0.5, 0.1));
    const along = hi[0] - lo[0] >= hi[1] - lo[1] ? [1, 0, 0] : [0, 1, 0];
    const eye = [c[0], c[1], ez];
    return { name, eye, target: [eye[0] + along[0], eye[1] + along[1], ez], fov: fv, persp: true, twoPoint: true };
  }
  const d = sideDir(side, front);
  if (side === 'aerial') {
    const dir = [d[0] * Math.cos(30 * RAD), d[1] * Math.cos(30 * RAD), Math.sin(30 * RAD)];
    const k = fitDistance(pts, c, dir, fovV, aspect) * 1.06;
    return { name, eye: [c[0] + dir[0] * k, c[1] + dir[1] * k, c[2] + dir[2] * k], target: c, fov: fovV, persp: true, twoPoint: false };
  }
  const ez = lo[2] + eyeHeight, t = [c[0], c[1], ez];
  const k = fitDistance(pts, t, d, fovV, aspect) * 1.06;
  return { name, eye: [t[0] + d[0] * k, t[1] + d[1] * k, ez], target: t, fov: fovV, persp: true, twoPoint: true };
}

/**
 * The ready camera for a render scene (its `bounds` and `up` as render-core.js reads them: Z up as ModelCraft, or Y up as BimCraft) and the
 * app's current camera {fov (vertical), aspect?}: → {eye, target, fov, persp, twoPoint} in the scene's own axes, or null with no bounds.
 */
export function readyForScene(side, scene, cam, { aspect = cam?.aspect || 1.5, front = null } = {}) {
  const b = scene && scene.bounds;
  if (!b) return null;
  const yUp = !!(scene.up && scene.up[1] === 1 && scene.up[2] !== 1);
  const p = yUp ? zUpFromYUp(b.min) : b.min.slice(), q = yUp ? zUpFromYUp(b.max) : b.max.slice();
  const box = { min: [0, 1, 2].map((i) => Math.min(p[i], q[i])), max: [0, 1, 2].map((i) => Math.max(p[i], q[i])) };
  const rc = readyCamera(side, box, { fovV: cam?.fov || 35, aspect, ...(front ? { front } : {}) });
  const cv = (v) => (yUp ? yUpFromZUp(v) : v);
  return { eye: cv(rc.eye), target: cv(rc.target), fov: rc.fov, persp: true, twoPoint: rc.twoPoint };
}

/** True when every corner of the box (or `pts`) is inside the camera's view (a little slack for rounding). */
export function boxInView(box, cam, aspect = 1.5, slack = 1e-6) {
  const { x, y, z } = axes(cam.eye, cam.target), tv = Math.tan((cam.fov * RAD) / 2), th = tv * aspect;
  return corners(box).every((p) => {
    const q = sub(p, cam.eye), depth = -dot(q, z);
    return depth > 0 && Math.abs(dot(q, x)) <= th * depth * (1 + slack) && Math.abs(dot(q, y)) <= tv * depth * (1 + slack);
  });
}

/** The sun's height in degrees for a place ({lat, lon, tz, month, day}) at a clock hour. A plain solar formula: no equation of time. */
export function sunAltitude(site = {}, hour = 12) {
  const { lat = 40, lon = -105, tz = Math.round(lon / 15), month = 6, day = 21 } = site;
  const cum = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334], N = (cum[month - 1] || 0) + day;
  const decl = 23.44 * RAD * Math.sin(((2 * Math.PI) / 365) * (N - 81));
  const H = (hour - 12 - (lon - tz * 15) / 15) * 15 * RAD, phi = lat * RAD;
  return Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H)))) / RAD;
}

/** The afternoon clock hour (quarter hours) whose sun height is nearest `alt` degrees: after the day's highest point. */
function hourFor(site, alt) {
  let noon = 12, hi = -90;
  for (let h = 6; h <= 18; h += 0.25) { const a = sunAltitude(site, h); if (a > hi) { hi = a; noon = h; } }
  if (alt >= hi) return noon;
  let best = noon, err = Infinity;
  for (let h = noon; h <= 24; h += 0.25) { const e = Math.abs(sunAltitude(site, h) - alt); if (e < err) { err = e; best = h; } }
  return best >= 24 ? 23.75 : best;
}

/**
 * The five named lights, as values of the settings (sky, brightness, this render's sun) over whatever else is set; every value stays
 * editable. Day = clear sky, sun near its highest; Overcast = overcast sky, same hour, half a stop brighter; Sunset = the warm sky, sun about 6 degrees up;
 * Dusk = the dusk sky, sun about 1 degree up; Night = the Night scene (sun down, 1 stop brighter; the lamps light it).
 * `site` = {month, day, lat, lon, tz} of the model's own sun. Without a place the sun's hour is a plain guess (noon, 18:30, 19:30).
 */
export function lightSettings(key, settings, site = {}) {
  if (!LIGHT_KEYS.includes(key)) throw new Error('Unknown light ' + JSON.stringify(key) + '. Lights: ' + LIGHT_KEYS.join(', ') + '.');
  const s0 = cleanSettings(settings), place = { ...site };
  const sun = (alt) => ({ month: place.month || 6, day: place.day || 21, hour: Number.isFinite(place.lat) ? hourFor(place, alt) : alt > 30 ? 13 : alt > 3 ? 18.5 : 19.5 });
  if (key === 'night') return { ...applyScene('night', s0, { lat: place.lat ?? 0 }) };
  const L = {
    day: { sky: 'clear', exposure: 0, sun: sun(90) },
    overcast: { sky: 'overcast', exposure: 0.5, sun: sun(90) },
    sunset: { sky: 'sunset', exposure: 0.5, sun: sun(6) },
    dusk: { sky: 'dusk', exposure: 1, sun: sun(1) },
  }[key];
  return cleanSettings({ ...s0, ...L });
}

/** Which named light these settings are ('' = none): the sky, the brightness and the sun's height tell. */
export function lightOf(settings, site = {}) {
  const s = cleanSettings(settings);
  for (const k of LIGHT_KEYS) {
    const m = lightSettings(k, s, site);
    if (m.sky === s.sky && m.exposure === s.exposure && JSON.stringify(m.sun) === JSON.stringify(s.sun)) return k;
  }
  return '';
}

export const VIEW_MAX_SIDE = 4096;
/** The assistant tool's input checks: side and light by name, width and height whole numbers 16 to 4096 (one may be missing). */
export function checkViewArgs(a = {}) {
  const out = {};
  if (a.side !== undefined && a.side !== null && a.side !== '') {
    if (!SIDES.has(a.side)) throw new Error('side must be one of ' + SIDE_KEYS.join(', ') + ' (got ' + JSON.stringify(a.side) + ').');
    out.side = a.side;
  }
  if (a.light !== undefined && a.light !== null && a.light !== '') {
    if (!LIGHT_KEYS.includes(a.light)) throw new Error('light must be one of ' + LIGHT_KEYS.join(', ') + ' (got ' + JSON.stringify(a.light) + ').');
    out.light = a.light;
  }
  for (const k of ['width', 'height']) {
    if (a[k] === undefined || a[k] === null) continue;
    if (!Number.isInteger(a[k]) || a[k] < 16 || a[k] > VIEW_MAX_SIDE) throw new Error(k + ' must be a whole number from 16 to ' + VIEW_MAX_SIDE + ' pixels.');
    out[k] = a[k];
  }
  if (!out.side && !out.light) throw new Error('Give a side, a light, or both.');
  return out;
}
