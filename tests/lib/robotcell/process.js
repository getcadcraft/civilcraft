/* SPDX-License-Identifier: Apache-2.0 */
/**
 * process.js — welding and painting processes for a robot cell (0.12 EC.19.2): the tool paths, the times, and what the process puts down. Both write a robot
 * program in the text of program.js, so the cell's collision, reach, limit and singularity checks run on it as on any other program.
 *
 * WELDING   weldSeam({ points, speed, workAngle, travelAngle, standoff, approach, arc: {volts, amps, process}, arcSignal }) → { text, length, arcTime, heatInput, points }
 *   points   the seam as a polyline [[x, y, z], …] in the cell (metres)      speed   travel speed, mm/s      standoff   torch height above the seam, mm
 *   normal   the surface normal the torch leans away from (default straight up, z)
 *   workAngle   degrees the torch leans sideways from the normal (0 = along the normal)   travelAngle   degrees leaning along the travel: positive = push (the torch
 *            points ahead of the weld), negative = drag
 *   Heat input per unit length  Q = k U I / (1000 v)  in kJ/mm for U volts, I amps, v mm/s: the arc energy per length times a thermal efficiency k.
 *   Values of k per process (MIG/MAG 0.8, TIG 0.6, manual metal arc 0.8, submerged arc 1.0) are as I remember them from the usual heat input standard and are
 *   NOT CHECKED against it; the person can type their own. The seam time is length / speed.
 * PAINTING  paintPatch({ centre, normal, width, height, strokeAxis, gun: {fan, flow, efficiency, standoff}, speed, overlap, runout, gunSignal, grid }) → { strokes, text, time, coverage }
 *   A flat rectangular patch, sprayed in parallel strokes along `strokeAxis` (0 = along the patch width, 1 = along its height), the gun a distance `standoff` away
 *   facing the patch. The deposit across one stroke is a triangle of full width `fan` (m) whose area is 1 (a simplification: real fans are rounder); at speed v
 *   m/s with flow Q (m^3/s of paint, as volume) and transfer efficiency e, a stroke leaves a film  h(y) = e Q f(y) / v  (m) at distance y from its line.
 *   The gun is switched on `runout` metres before the patch and off `runout` metres after (the fan has no length along the stroke: the end of a stroke is a straight edge).
 *   Strokes sit `spacing = fan (1 - overlap)` apart. With a triangle profile and 50 percent overlap the sum of strokes is exactly flat inside the patch, and the
 *   mean film is e Q / (v spacing) (the paint put down per area swept); the tests check both.
 *   coverage → { grid, nx, ny, mean, min, max, cv, within(lo, hi) share of the patch inside [lo, hi], sprayedVolume, onPatchShare, filmAt(x, y) }
 * Not done: curved surfaces (the patch is flat), paint flowing, drying, a gun that changes its distance, the part moving on a conveyor, an air-flow model.
 */
import * as M from '../motion/math.js';
import { msg } from './msgs.js';

export const THERMAL_EFFICIENCY = { 'mig-mag': 0.8, tig: 0.6, mma: 0.8, sub: 1.0 };   // NOT CHECKED against the standard (from memory)
const D = 180 / Math.PI;

const frameFor = (zAxis, xHint) => {   // right-handed frame with z = zAxis, x as close to xHint as possible
  const z = M.unit(zAxis); let x = M.sub(xHint, M.scale(z, M.dot(xHint, z))); if (M.norm(x) < 1e-9) x = M.cross(z, Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  x = M.unit(x); const y = M.cross(z, x);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
};
const rpyText = (R) => M.toRpy(R).map((a) => (a * D).toFixed(4)).join(' ');
const pt = (name, p, R) => 'point ' + name + ' pose ' + p.map((v) => v.toFixed(5)).join(' ') + ' ' + rpyText(R);

export function weldSeam({ points, speed = 8, workAngle = 0, travelAngle = 10, standoff = 15, normal = [0, 0, 1], approach = 60, arc = { volts: 24, amps: 220, process: 'mig-mag' }, arcSignal = 1, speedPct = 100, name = 'w' } = {}) {
  const problems = [];
  if (!Array.isArray(points) || points.length < 2) return { ok: false, problems: [M.problem('robotcell.weld.points', 'error', msg('rcell.weld.points'))] };
  if (!(speed > 0)) problems.push(M.problem('robotcell.weld.speed', 'error', msg('rcell.weld.speed')));
  const n = M.unit(normal), lines = [], used = [];
  let length = 0;
  for (let i = 0; i + 1 < points.length; i++) length += M.norm(M.sub(points[i + 1], points[i]));
  const orient = (i) => {
    const t = M.unit(M.sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i === points.length - 1 ? i - 1 : i, 0)])), side = M.cross(n, t);
    const wa = workAngle / D, ta = travelAngle / D;
    // torch axis (pointing from the torch to the seam) = - normal, leaned sideways by the work angle about the travel direction and along the travel by the
    // travel angle about the side direction; push = the torch end leads
    let a = M.scale(n, -1);
    const lean = (v, axis, ang) => M.add(M.add(M.scale(v, Math.cos(ang)), M.scale(M.cross(axis, v), Math.sin(ang))), M.scale(axis, M.dot(axis, v) * (1 - Math.cos(ang))));
    a = lean(a, t, wa); a = lean(a, side, -ta);
    return { R: frameFor(a, t), a };
  };
  points.forEach((p, i) => {
    const o = orient(i), tip = M.sub(p, M.scale(o.a, standoff / 1000));
    used.push({ p: tip, R: o.R, seam: p });
  });
  const first = used[0], last = used[used.length - 1], up = (u, d) => M.sub(u.p, M.scale(M.unit(M.mvec(u.R, [0, 0, 1])), d / 1000));
  lines.push('# Weld seam ' + points.length + ' points, ' + (length * 1000).toFixed(1) + ' mm at ' + speed + ' mm/s. The torch tip stands ' + standoff + ' mm off the seam.'); // i18n-ignore: comment line written into the generated program text
  lines.push(pt(name + '_in', up(first, approach), first.R)); lines.push(pt(name + '0', first.p, first.R));
  used.slice(1).forEach((u, i) => lines.push(pt(name + (i + 1), u.p, u.R)));
  lines.push(pt(name + '_out', up(last, approach), last.R));
  lines.push('movel ' + name + '_in'); lines.push('movel ' + name + '0');
  lines.push('out ' + arcSignal + ' on');
  const pct = speedPct; used.slice(1).forEach((u, i) => lines.push('movel ' + name + (i + 1) + ' speed ' + pct));
  lines.push('out ' + arcSignal + ' off'); lines.push('movel ' + name + '_out');
  const k = THERMAL_EFFICIENCY[arc.process] ?? arc.efficiency ?? 0.8, heatInput = speed > 0 ? k * arc.volts * arc.amps / (1000 * speed) : NaN;
  return { ok: !problems.length, text: lines.join('\n') + '\n', length, arcTime: speed > 0 ? length * 1000 / speed : NaN, heatInput, efficiency: k, points: used, problems };
}

const tri = (d, W) => { const a = Math.abs(d); return a >= W / 2 ? 0 : (2 / W) * (1 - 2 * a / W); };
export function paintPatch({ centre = [0, 0, 0], normal = [0, 0, 1], width = 1, height = 1, strokeAxis = 0, gun = {}, speed = 0.5, overlap = 0.5, runout = 0.1, gunSignal = 2, grid = 0.01, name = 'p' } = {}) {
  const problems = [];
  const fan = gun.fan ?? 0.2, flow = gun.flow ?? 2e-6, eff = gun.efficiency ?? 0.7, stand = gun.standoff ?? 0.25;
  if (!(fan > 0) || !(speed > 0) || !(overlap >= 0 && overlap < 1) || !(flow > 0)) return { ok: false, problems: [M.problem('robotcell.paint.input', 'error', msg('rcell.paint.input'))] };
  const n = M.unit(normal), F = frameFor(n, strokeAxis === 0 ? [1, 0, 0] : [0, 1, 0]);   // F columns: u (along the patch's first axis), v, n
  const u = [F[0], F[3], F[6]], v = [F[1], F[4], F[7]], ex = strokeAxis === 0 ? width : height, ey = strokeAxis === 0 ? height : width;   // stroke runs along u, steps along v
  const spacing = fan * (1 - overlap), count = Math.max(1, Math.ceil(ey / spacing - 1e-9) + 1), span = (count - 1) * spacing, y0 = -span / 2;
  const strokes = [];
  for (let i = 0; i < count; i++) {
    const y = y0 + i * spacing, dir = i % 2 ? -1 : 1, xa = -(ex / 2 + runout) * dir, xb = (ex / 2 + runout) * dir;
    const at = (x) => M.add(M.add(M.add(centre, M.scale(u, x)), M.scale(v, y)), M.scale(n, stand));
    strokes.push({ index: i, y, from: at(xa), to: at(xb), x0: Math.min(xa, xb), x1: Math.max(xa, xb) });
  }
  // the gun looks along -n; its x axis follows the stroke (u for even strokes)
  const R = (dir) => frameFor(M.scale(n, -1), M.scale(u, dir));
  const lines = ['# Paint: ' + count + ' strokes of ' + (ex + 2 * runout).toFixed(3) + ' m at ' + speed + ' m/s, spacing ' + (spacing * 1000).toFixed(1) + ' mm, gun ' + (stand * 1000).toFixed(0) + ' mm off the patch.']; // i18n-ignore: comment line written into the generated program text
  strokes.forEach((s, i) => { const dir = i % 2 ? -1 : 1; lines.push(pt(name + i + 'a', s.from, R(dir))); lines.push(pt(name + i + 'b', s.to, R(dir))); });
  strokes.forEach((s, i) => { lines.push('movel ' + name + i + 'a'); lines.push('out ' + gunSignal + ' on'); lines.push('movel ' + name + i + 'b'); lines.push('out ' + gunSignal + ' off'); });
  const strokeLen = ex + 2 * runout, time = count * strokeLen / speed;
  // film on a grid over the patch plus a margin of one fan, to count the overspray
  const margin = fan / 2, nx = Math.round((ex + 2 * margin) / grid), ny = Math.round((ey + 2 * margin) / grid), film = new Float64Array(nx * ny), q = eff * flow / speed;
  let volumeAll = 0, volumeOn = 0;
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const X = -ex / 2 - margin + (ix + 0.5) * grid, Y = -ey / 2 - margin + (iy + 0.5) * grid; let h = 0;
    for (const s of strokes) { if (X >= s.x0 && X <= s.x1) h += q * tri(Y - s.y, fan); }
    film[iy * nx + ix] = h; volumeAll += h * grid * grid;
    if (Math.abs(X) <= ex / 2 && Math.abs(Y) <= ey / 2) volumeOn += h * grid * grid;
  }
  const inside = [];
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { const X = -ex / 2 - margin + (ix + 0.5) * grid, Y = -ey / 2 - margin + (iy + 0.5) * grid; if (Math.abs(X) <= ex / 2 && Math.abs(Y) <= ey / 2) inside.push(film[iy * nx + ix]); }
  const mean = inside.reduce((s, x) => s + x, 0) / inside.length, min = Math.min(...inside), max = Math.max(...inside), sd = Math.sqrt(inside.reduce((s, x) => s + (x - mean) ** 2, 0) / inside.length);
  const coverage = { grid: film, nx, ny, cell: grid, extent: [ex + 2 * margin, ey + 2 * margin], mean, min, max, cv: mean > 0 ? sd / mean : NaN, within: (lo, hi) => inside.filter((x) => x >= lo && x <= hi).length / inside.length, sprayedVolume: volumeAll, onPatchShare: volumeAll > 0 ? volumeOn / volumeAll : 0 };
  if (min < 0.5 * mean) problems.push(M.problem('robotcell.paint.gap', 'warning', msg('rcell.paint.gap', { pct: (100 * min / mean).toFixed(0) })));
  return { ok: true, strokes, text: lines.join('\n') + '\n', time, spacing, coverage, problems, meanFormula: eff * flow / (speed * spacing) };
}
