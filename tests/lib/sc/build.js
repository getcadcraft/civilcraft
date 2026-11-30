/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * build.js — cc-sc: one stored body made ready to show (the same code in the app's workers and the tests).
 *
 *   buildBody(bytes, { quality = 1, matrix = null }) → { form: 'brep' | 'mesh', positions: Float64Array (mm, Z up, placed),
 *       indices, triFace, cornerNormals: Float32Array, edgeSegs: Float32Array, segEdge: Int32Array, faces, edges,
 *       surfaces: { face surface kind → count }, curves: { edge curve kind → count }, round: { surfs, triSurf } | null,
 *       failed: [{ face, surface, code, vars }], closed, open, over, volume, area, min, max, gap, chord, angle,
 *       color, paint, solid (the record's counts of shells and regions) }  or  { error: { code, vars } }
 *   transferables(result) → the buffers to hand to another thread
 */
import { decodeBody } from './body.js';
import { tessellate, tolerancesFor } from './tess.js';
import { measureMesh, watertight } from './measure.js';
import { ScError, cross, sub, add, mul, unit, dot, len } from './eval.js';

export function buildBody(bytes, { quality = 1, matrix = null } = {}) {
  try {
    const body = decodeBody(bytes);
    let mesh, tol = { chord: 0, angle: 0 };
    const surfaces = {}, curves = {};
    if (body.form === 'mesh') {
      mesh = { positions: body.positions, indices: body.indices, triFace: Int32Array.from({ length: body.indices.length / 3 }, (_, i) => i), edgeSegs: new Float32Array(0), segEdge: new Int32Array(0), faces: 0, failed: [], gap: { edgeOnFace: 0, vertex: 0, over: 0 } };
    } else {
      tol = tolerancesFor(body.solid, quality);
      mesh = tessellate(body.solid, tol);
      for (const f of body.solid.faces) surfaces[f.surface.kind] = (surfaces[f.surface.kind] || 0) + 1;
      for (const e of body.solid.edges) curves[e.curve.kind] = (curves[e.curve.kind] || 0) + 1;
    }
    const { indices, triFace } = mesh;
    let { positions, edgeSegs } = mesh;
    const mirrored = matrix ? det(matrix) < 0 : false;
    if (matrix) {
      positions = placed(positions, matrix, Float64Array);
      edgeSegs = placed(edgeSegs, matrix, Float32Array);
      if (mirrored) for (let i = 0; i < indices.length; i += 3) { const a = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = a; }
    }
    const m = measureMesh(positions, indices), w = watertight(indices, positions.length / 3);
    return {
      form: body.form, positions, indices, triFace, edgeSegs, segEdge: mesh.segEdge,
      cornerNormals: body.form === 'brep' ? smoothNormals(positions, indices, triFace) : null,
      faces: mesh.faces, edges: body.form === 'brep' ? body.solid.edges.length : 0, surfaces, curves,
      round: body.form === 'brep' && !matrix ? roundSurfaces(body.solid, triFace) : null,
      failed: mesh.failed, closed: w.closed, open: w.open, over: w.over, volume: m.volume, area: m.area, min: m.min, max: m.max,
      gap: mesh.gap, chord: tol.chord, angle: tol.angle, color: body.color, paint: body.paint,
    };
  } catch (e) {
    return { error: { code: e instanceof ScError ? e.code : 'ccsc.err.body', vars: e instanceof ScError ? e.vars : { why: String(e && e.message).slice(0, 120) } } };
  }
}

export const transferables = (r) => ['positions', 'indices', 'triFace', 'cornerNormals', 'edgeSegs', 'segEdge'].map((k) => r[k]?.buffer).filter(Boolean);

const det = (m) => dot([m[0], m[1], m[2]], cross([m[4], m[5], m[6]], [m[8], m[9], m[10]]));
function placed(P, m, Type) {
  const out = new Type(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  return out;
}

/** A normal per triangle corner, averaged within its face only, so curved faces shade smooth and edges stay sharp. */
function smoothNormals(P, I, triFace) {
  const nt = I.length / 3, out = new Float32Array(nt * 9), flat = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = I[3 * t] * 3, b = I[3 * t + 1] * 3, c = I[3 * t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    flat[3 * t] = uy * vz - uz * vy; flat[3 * t + 1] = uz * vx - ux * vz; flat[3 * t + 2] = ux * vy - uy * vx;
  }
  for (let from = 0, to; from < nt; from = to) {
    for (to = from + 1; to < nt && triFace[to] === triFace[from]; to++) { /* one face's run */ }
    const sum = new Map();
    for (let t = from; t < to; t++) for (let k = 0; k < 3; k++) {
      let s = sum.get(I[3 * t + k]);
      if (!s) sum.set(I[3 * t + k], s = [0, 0, 0]);
      s[0] += flat[3 * t]; s[1] += flat[3 * t + 1]; s[2] += flat[3 * t + 2];
    }
    for (let t = from; t < to; t++) for (let k = 0; k < 3; k++) {
      const s = sum.get(I[3 * t + k]), l = Math.hypot(s[0], s[1], s[2]) || 1;
      out[9 * t + 3 * k] = s[0] / l; out[9 * t + 3 * k + 1] = s[1] / l; out[9 * t + 3 * k + 2] = s[2] / l;
    }
  }
  return out;
}

/** The faces the file names as plane, cylinder, cone, sphere or torus, in the form a PartCraft mesh body keeps them. */
function roundSurfaces(solid, triFace) {
  const surfs = [], of = new Int32Array(solid.faces.length).fill(-1);
  solid.faces.forEach((f, i) => {
    const s = f.surface;
    let out = null;
    if (s.kind === 'plane' || s.kind === 'plane_through') {
      const a = s.kind === 'plane' ? s.u_axis : sub(s.u_point, s.origin), b = s.kind === 'plane' ? s.v_axis : sub(s.v_point, s.origin);
      const n = unit(cross(a, b));
      if (len(n) > 0.5) out = { type: 'plane', n, o: [...s.origin] };
    } else if (s.kind === 'cylinder') out = { type: 'cylinder', o: [...s.frame.origin], d: unit(cross(s.frame.x_axis, s.frame.y_axis)), r: s.radius };
    else if (s.kind === 'sphere') out = { type: 'sphere', c: [...s.frame.origin], r: s.radius };
    else if (s.kind === 'torus' && s.major_radius > s.minor_radius) out = { type: 'torus', c: [...s.frame.origin], d: unit(cross(s.frame.x_axis, s.frame.y_axis)), R: s.major_radius, r: s.minor_radius };
    else if (s.kind === 'cone' && Math.abs(Math.tan(s.half_angle)) > 1e-9) {
      const z = unit(cross(s.frame.x_axis, s.frame.y_axis)), k = Math.tan(s.half_angle);
      out = { type: 'cone', o: add(s.frame.origin, mul(z, -s.radius_at_origin / k)), d: k > 0 ? z : mul(z, -1), k: Math.abs(k) };
    }
    if (out) { of[i] = surfs.length; surfs.push(out); }
  });
  return surfs.length ? { surfs, triSurf: Int32Array.from(triFace, (f) => of[f]) } : null;
}
