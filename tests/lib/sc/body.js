/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * body.js — cc-sc: one stored body of a .sc file, decoded and checked. Untrusted: every index, number, knot vector and
 * count is checked before anything walks the record. Two stored forms:
 *   "SCBREP05" + tagged values { solid (geometry schema 4), metadata, runtime }   an exact B-rep, 64-bit
 *   "SCMESH01" | "SCMESH02" + u32 header length + JSON header + f64 positions + u32 triangles [+ f64 corner normals]
 *                                                                                  the triangles exactly as the body holds them
 *   decodeBody(bytes) → { form: 'brep', solid, color, paint } | { form: 'mesh', positions: Float64Array,
 *       indices: Uint32Array, color, paint }; throws ScError (a body that cannot be read is reported, never dropped)
 *   decodeMeshBlob(bytes) → the same mesh shape from a source blob (u64 counts: "SCMESH01" of an imported mesh)
 *   checkBrep(solid)
 */
import { readValue, MAX_BODY_BYTES } from './binary.js';
import { fail } from './eval.js';

const SKIP = new Set(['history', 'face_sources', 'boundaries']);
const MAX_MESH_TRIS = 5000000;
const ascii = (b, n) => String.fromCharCode(...b.subarray(0, n));

export function decodeBody(bytes) {
  if (bytes.length > MAX_BODY_BYTES || bytes.length < 12) fail('ccsc.err.truncated');
  const magic = ascii(bytes, 8);
  if (magic === 'SCMESH01' || magic === 'SCMESH02') return decodeCachedMesh(bytes);
  if (magic !== 'SCBREP05') fail('ccsc.err.body_version', { version: /^SC[A-Z]+\d\d$/.test(magic) ? magic : '?' });
  const { value, end } = readValue(bytes, 8, { skip: SKIP });
  if (end !== bytes.length) fail('ccsc.err.bad_value');
  if (!value || typeof value !== 'object' || !value.solid || !value.metadata) fail('ccsc.err.bad_record');
  checkBrep(value.solid);
  return { form: 'brep', solid: value.solid, color: rgb(value.metadata.color), paint: paintOf(value.metadata.paint, value.solid.faces.length) };
}

const unit01 = (x) => Number.isFinite(x) && x >= 0 && x <= 1;
const rgb = (c) => (Array.isArray(c) && c.length === 3 && c.every(unit01) ? [...c] : null);
function paintOf(p, faces) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.faces)) return null;
  return { opacity: unit01(p.opacity) ? p.opacity : 1, faces: p.faces.filter((f) => f && Number.isInteger(f.face) && f.face >= 0 && f.face < faces && rgb(f.color)).map((f) => ({ face: f.face, color: rgb(f.color), opacity: unit01(f.opacity) ? f.opacity : 1 })) };
}

function decodeCachedMesh(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hlen = dv.getUint32(8, true);
  if (hlen > 16 << 20 || 12 + hlen > bytes.length) fail('ccsc.err.truncated');
  let head;
  try { head = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + hlen))); } catch { fail('ccsc.err.bad_record'); }
  const nv = head?.positions, nt = head?.triangles, nn = head?.corner_normals || 0;
  if (!Number.isInteger(nv) || !Number.isInteger(nt) || nv < 0 || nt < 0 || nt > MAX_MESH_TRIS || (nn !== 0 && nn !== nt)) fail('ccsc.err.bad_record');
  if (12 + hlen + nv * 24 + nt * 12 + nn * 72 !== bytes.length) fail('ccsc.err.truncated');
  const { positions, indices } = meshArrays(dv, 12 + hlen, nv, nt);
  return { form: 'mesh', positions, indices, color: rgb(head.color), paint: paintOf(head.paint, nt) };
}

function meshArrays(dv, at, nv, nt) {
  const positions = new Float64Array(nv * 3), indices = new Uint32Array(nt * 3);
  for (let i = 0; i < positions.length; i++, at += 8) { const x = dv.getFloat64(at, true); if (!(Math.abs(x) <= 1e12)) fail('ccsc.err.bad_value'); positions[i] = x; }
  for (let i = 0; i < indices.length; i++, at += 4) { const k = dv.getUint32(at, true); if (k >= nv) fail('ccsc.err.bad_index'); indices[i] = k; }
  return { positions, indices };
}

export function decodeMeshBlob(bytes) {
  const magic = ascii(bytes, 8);
  if (magic !== 'SCMESH01') fail('ccsc.err.body_version', { version: magic.slice(0, 8) });
  if (bytes.length < 24) fail('ccsc.err.truncated');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nc = Number(dv.getBigUint64(8, true)), ni = Number(dv.getBigUint64(16, true));
  if (nc % 3 || ni % 3 || ni / 3 > MAX_MESH_TRIS || 24 + nc * 8 + ni * 4 !== bytes.length) fail('ccsc.err.truncated');
  return { form: 'mesh', ...meshArrays(dv, 24, nc / 3, ni / 3), color: null, paint: null };
}

// ---------------------------------------------------------------- the record's structure

const MAX_ITEMS = 4000000, MAX_DEG = 16, MAX_CTRL = 4096;

export function checkBrep(s) {
  let items = 0;
  const bad = (why) => fail('ccsc.err.bad_record', { why });
  const add = (n) => { items += n; if (items > MAX_ITEMS) fail('ccsc.err.budget'); };
  const num = (x) => { if (!(typeof x === 'number' && Math.abs(x) <= 1e12)) bad('number'); };
  const list = (a, min = 0, max = MAX_ITEMS) => { if (!Array.isArray(a) || a.length < min || a.length > max) bad('list'); add(a.length); return a; };
  const point = (p, n) => { if (!Array.isArray(p) || p.length !== n) bad('point'); for (const x of p) num(x); };
  const index = (i, n) => { if (!(Number.isInteger(i) && i >= 0 && i < n)) bad('index'); };
  const obj = (o) => { if (!o || typeof o !== 'object' || Array.isArray(o)) bad('object'); return o; };
  const knots = (k, n) => {
    list(k, 4);
    const p = k.length - n - 1;
    if (!(n >= 2 && n <= MAX_CTRL && p >= 1 && p <= MAX_DEG && p < n)) bad('spline size');
    for (let i = 0; i < k.length; i++) { num(k[i]); if (i && k[i] < k[i - 1]) bad('knot order'); }
    if (!(k[p] < k[n])) bad('knot domain');
    for (let i = p + 1, run = 0; i < k.length; i++) { run = k[i] === k[i - p - 1] ? 1 : 0; if (run) bad('knot multiplicity'); }
  };
  const rows = (a, n, rational) => { list(a, 2, MAX_CTRL); for (const r of a) { point(r, n); if (rational && !(r[n - 1] >= 1e-12)) bad('weight'); } };
  const frame = (f) => { obj(f); point(f.origin, 3); point(f.x_axis, 3); point(f.y_axis, 3); };
  const radius = (r) => { if (!(r > 1e-12 && r <= 1e12)) bad('radius'); };
  const curve = (c, depth) => {
    if (depth > 16) bad('depth');
    obj(c); add(1);
    switch (c.kind) {
      case 'line': point(c.start, 3); point(c.end, 3); break;
      case 'circle': frame(c.frame); radius(c.radius); break;
      case 'ellipse': frame(c.frame); list(c.radii, 2, 2).forEach(radius); break;
      case 'polyline': list(c.points, 2).forEach((p) => point(p, 3)); break;
      case 'spline': rows(c.points, 3, false); knots(c.knots, c.points.length); break;
      case 'rational_spline': rows(c.homogeneous, 4, true); knots(c.knots, c.homogeneous.length); break;
      case 'surface_intersection': list(c.surfaces, 2, 2).forEach((x) => surface(x, depth + 1)); curve(c.leader, depth + 1); num(c.tolerance); break;
      default: fail('ccsc.err.curve_kind', { kind: String(c.kind).slice(0, 40) });
    }
  };
  const surface = (f, depth) => {
    if (depth > 16) bad('depth');
    obj(f); add(1);
    switch (f.kind) {
      case 'plane': point(f.origin, 3); point(f.u_axis, 3); point(f.v_axis, 3); break;
      case 'plane_through': point(f.origin, 3); point(f.u_point, 3); point(f.v_point, 3); break;
      case 'cylinder': case 'sphere': frame(f.frame); radius(f.radius); break;
      case 'cone': frame(f.frame); num(f.radius_at_origin); num(f.half_angle); break;
      case 'torus': frame(f.frame); num(f.major_radius); radius(f.minor_radius); if (f.tube_start !== undefined) num(f.tube_start); break;
      case 'ball_patch': point(f.center, 3); radius(f.radius); break;
      case 'blend': break;   // its definition is not read: the face's net (nurbs) is the geometry
      case 'spline': case 'rational_spline': {
        const rat = f.kind === 'rational_spline', g = list(rat ? f.homogeneous : f.points, 2, MAX_CTRL);
        let cols = 0;
        for (const r of g) { rows(r, rat ? 4 : 3, rat); if (cols && r.length !== cols) bad('ragged surface'); cols = r.length; }
        knots(f.u_knots, g.length); knots(f.v_knots, cols);
        break;
      }
      case 'placed_revolution': curve(f.profile, depth + 1); point(f.origin, 3); point(f.axis, 3); list(f.matrix, 4, 4).forEach((r) => point(r, 4)); break;
      default: fail('ccsc.err.surface_kind', { kind: String(f.kind).slice(0, 40) });
    }
  };
  obj(s);
  if (s.version !== 4) fail('ccsc.err.body_version', { version: 'geometry ' + String(s.version).slice(0, 8) });
  list(s.regions, 1); list(s.shells, 0, 1024); list(s.faces); list(s.edges); list(s.vertices);
  const nf = s.faces.length, ne = s.edges.length, nv = s.vertices.length;
  for (const v of s.vertices) { obj(v); point(v.point, 3); num(v.tolerance); }
  for (const e of s.edges) {
    obj(e); curve(e.curve, 0);
    if (e.nurbs !== undefined && e.nurbs !== null) { curve(e.nurbs, 0); if (!/spline$/.test(e.nurbs.kind)) bad('edge form'); }
    point(e.interval, 2); if (!(e.interval[0] < e.interval[1])) bad('interval');
    list(e.vertices, 2, 2).forEach((i) => index(i, nv));
    num(e.tolerance); list(e.uses);
  }
  for (const f of s.faces) {
    obj(f); surface(f.surface, 0);
    if (f.nurbs !== undefined && f.nurbs !== null) { surface(f.nurbs, 0); if (!/spline$/.test(f.nurbs.kind)) bad('face form'); }
    for (const l of list(f.loops, 1)) {
      obj(l);
      if (l.kind === 'vertex') { index(l.vertex, nv); continue; }
      if (l.kind !== 'edges') bad('loop kind');
      for (const u of list(l.edges, 1)) {
        obj(u); index(u.edge, ne);
        const c = obj(u.pcurve), rat = c.kind === 'rational_spline';
        if (!rat && c.kind !== 'spline') bad('pcurve kind');
        const P = rat ? c.homogeneous : c.points;
        rows(P, rat ? 3 : 2, rat); knots(c.knots, P.length);
      }
    }
  }
  for (const sh of s.shells) {
    obj(sh);
    if (sh.kind === 'faces') for (const o of list(sh.faces)) { obj(o); index(o.face, nf); }
    else if (sh.kind === 'wire') list(sh.edges).forEach((i) => index(i, ne));
    else if (sh.kind === 'vertex') index(sh.vertex, nv);
    else bad('shell kind');
  }
  for (const r of s.regions) { obj(r); list(r.shells).forEach((i) => index(i, s.shells.length)); }
  return s;
}
