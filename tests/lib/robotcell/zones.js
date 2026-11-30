/* SPDX-License-Identifier: Apache-2.0 */
/**
 * zones.js — safety zones in a cell and a calibration fit (0.12 EC.19.2). An aid for planning a cell, never a safety function and never a certificate.
 *
 *   makeZone({name, kind: 'keepout' | 'speed', shape: 'box' | 'cylinder' | 'sphere', centre, size | radius, height, yaw, limit}) → zone
 *        box: size [x, y, z] (metres, turned by yaw about z); cylinder: radius + height, axis z; sphere: radius. A speed zone carries `limit`, the largest
 *        tool point speed allowed inside it (m/s).
 *   zoneContains(zone, p) → boolean
 *   checkZones(cell, analysis, zones) → { ok, violations: [{zone, kind, line, label, from, to, piece | speed, limit}], problems }
 *        keepout: any robot piece or the tool touching the zone or inside it, at any sample of any move (the samples of the analysis; the step is stated there)
 *        speed:   the tool point's speed between two samples while the tool point is inside the zone, against the limit
 *   separationDistance({ approach = 1.6, reaction, stop, intrusion = 0 }) → metres: S = K (t1 + t2) + C, the form of the minimum distance for a
 *        protective device in ISO 13855 (K the approach speed, t1 the device's response, t2 the machine's stopping time, C an intrusion allowance).
 *        Both 1.6 m/s (the figure for the walking speed) and the form of the formula are from memory of that standard, which we do not hold: NOT CHECKED
 *        against the standard. Use the figure your standard and your risk assessment give.
 *   stopDistance(cell, speed, { reaction = 0.1 }) → metres: the tool point's travel from the stop command at `speed`: v * reaction + v^2 / (2 a), a = cell.tcp.a
 *   fitRigid(nominal, measured) → { R, p, rms, errors[] }   the rigid transform T with measured ~ T nominal (Horn 1987, "Closed-form solution of absolute
 *        orientation using unit quaternions": the top eigenvector of a 4 x 4 symmetric matrix, by Jacobi rotations), with the residual at each point
 *   applyCalibration(cell, T) → sets the base of the cell so the model matches the measured cell (the base pose is composed with T)
 */
import * as M from '../motion/math.js';
import { box, cylinder, sphere, bounds } from './geom.js';
import { buildBvh, meshMesh, pointInside } from './collide.js';
import { msg } from './msgs.js';

export function makeZone(o) {
  const centre = o.centre || [0, 0, 0], yaw = o.yaw || 0;
  const mesh = o.shape === 'sphere' ? sphere(o.radius) : o.shape === 'cylinder' ? cylinder(o.radius, o.height) : box(o.size);
  return { name: o.name, kind: o.kind || 'keepout', shape: o.shape, centre, yaw, size: o.size, radius: o.radius, height: o.height, limit: o.limit, T: { R: M.rotZ(yaw), p: centre.slice() }, mesh, bvh: buildBvh(mesh) };
}
export function zoneContains(z, p) {
  const q = M.mTvec(z.T.R, M.sub(p, z.T.p));
  if (z.shape === 'box') return Math.abs(q[0]) <= z.size[0] / 2 && Math.abs(q[1]) <= z.size[1] / 2 && Math.abs(q[2]) <= z.size[2] / 2;
  if (z.shape === 'cylinder') return Math.hypot(q[0], q[1]) <= z.radius && Math.abs(q[2]) <= z.height / 2;
  return M.norm(q) <= z.radius;
}
const interval = (arr, seg, key, make) => { let e = arr.find((x) => x.line === seg.line && x.label === seg.label && x.key === key); if (!e) { e = make(); e.key = key; arr.push(e); } return e; };

export function checkZones(cell, analysis, zones) {
  const violations = [], problems = [];
  for (const seg of analysis.segments) {
    if (!seg.qs || !seg.qs.length || seg.op === 'start') continue;
    let prevP = null, prevT = null;
    seg.qs.forEach((q, k) => {
      const t = seg.t0 + (seg.ts[k] ?? 0), poses = cell.poses(q), tp = cell.toolPoint(q);
      for (const z of zones) {
        if (z.kind === 'keepout') {
          cell.pieces.forEach((pc, i) => {
            if (pc.kind === 'cell') return;
            const T = poses[i];
            let hit = !!meshMesh(pc.bvh, T, z.bvh, z.T);
            if (!hit) { const m = pc.bvh.mesh; for (const v of m.pos) if (zoneContains(z, M.T_apply(T, v))) { hit = true; break; } }
            if (hit) { const e = interval(violations, seg, z.name + '|' + pc.owner, () => ({ zone: z.name, kind: 'keepout', line: seg.line, label: seg.label, from: t, to: t, piece: pc.owner })); e.to = t; }
          });
        } else if (z.kind === 'speed' && prevP && zoneContains(z, tp) && t > prevT) {
          const v = M.norm(M.sub(tp, prevP)) / (t - prevT);
          if (v > z.limit + 1e-9) { const e = interval(violations, seg, z.name + '|speed', () => ({ zone: z.name, kind: 'speed', line: seg.line, label: seg.label, from: t, to: t, speed: v, limit: z.limit })); e.to = t; e.speed = Math.max(e.speed, v); }
        }
      }
      prevP = tp; prevT = t;
    });
  }
  const groups = new Map();
  for (const v of violations) { delete v.key; const k = v.line + '|' + v.label + '|' + v.zone + '|' + v.kind; let g = groups.get(k); if (!g) groups.set(k, g = { v, pieces: [], from: v.from, to: v.to }); if (v.piece) g.pieces.push(v.piece); g.from = Math.min(g.from, v.from); g.to = Math.max(g.to, v.to); g.v.speed = Math.max(g.v.speed || 0, v.speed || 0); }
  for (const { v, pieces, from, to } of groups.values()) problems.push(M.problem('robotcell.zone.' + v.kind, 'error', v.kind === 'keepout' ? msg(pieces.length > 1 ? 'rcell.zones.keepout.many' : 'rcell.zones.keepout.one', { line: v.line, label: v.label, pieces: pieces.join(', '), zone: v.zone, from: from.toFixed(2), to: to.toFixed(2) }) : msg('rcell.zones.speed', { line: v.line, label: v.label, speed: v.speed.toFixed(3), zone: v.zone, limit: v.limit }), [], { line: v.line }));
  return { ok: !violations.length, violations, problems };
}

export const separationDistance = ({ approach = 1.6, reaction = 0, stop = 0, intrusion = 0 } = {}) => approach * (reaction + stop) + intrusion;
export const stopDistance = (cell, speed, { reaction = 0.1 } = {}) => speed * reaction + (speed * speed) / (2 * cell.tcp.a);

function jacobiEigen(A) {   // symmetric 4x4: returns {values, vectors (columns)}
  const n = A.length, V = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0))), a = A.map((r) => r.slice());
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
      for (let k = 0; k < n; k++) { const pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
      for (let k = 0; k < n; k++) { const kp = V[k][p], kq = V[k][q]; V[k][p] = c * kp - s * kq; V[k][q] = s * kp + c * kq; }
    }
  }
  return { values: a.map((r, i) => r[i]), vectors: V };
}
export function fitRigid(nominal, measured) {
  const n = nominal.length; if (n < 3 || measured.length !== n) return { ok: false, text: msg('rcell.zones.fit') };
  const cn = [0, 0, 0], cm = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { cn[k] += nominal[i][k] / n; cm[k] += measured[i][k] / n; }
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) { const a = M.sub(nominal[i], cn), b = M.sub(measured[i], cm); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += a[r] * b[c]; }
  const [[sxx, sxy, sxz], [syx, syy, syz], [szx, szy, szz]] = S;
  const N = [[sxx + syy + szz, syz - szy, szx - sxz, sxy - syx], [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz], [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy], [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz]];
  const { values, vectors } = jacobiEigen(N); let best = 0; for (let i = 1; i < 4; i++) if (values[i] > values[best]) best = i;
  let [w, x, y, z] = vectors.map((r) => r[best]); const l = Math.hypot(w, x, y, z); w /= l; x /= l; y /= l; z /= l;
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
  const p = M.sub(cm, M.mvec(R, cn)), errors = nominal.map((a, i) => M.norm(M.sub(M.T_apply({ R, p }, a), measured[i])));
  return { ok: true, R, p, errors, rms: Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / n) };
}
export function applyCalibration(cell, T) { cell.base = M.T_mul(T, cell.base); cell._rebuild(); return cell.base; }
void bounds;
