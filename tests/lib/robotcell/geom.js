/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geom.js — shapes for robot cells (0.12 EC.19): boxes, cylinders and spheres as closed triangle meshes, STL in and out, and the geometry of
 * a URDF file (the <visual> and <collision> shapes of each link, which lib/motion's reader leaves out because they are not part of the motion model).
 *
 *   mesh = {pos: [[x, y, z], ...], tri: [[i, j, k], ...]}   metres, outward normals (counter-clockwise seen from outside)
 *   box([x, y, z]) · cylinder(radius, length, n = 24) (axis z, centred, as URDF has it) · sphere(radius, n = 16)
 *   readStl(bytes | text) → {mesh, problems}   binary or ASCII; identical corners are welded, so a closed STL is a closed mesh
 *   writeStl(mesh, name) → Uint8Array (binary)
 *   transformed(mesh, T, scale?) · volume(mesh) (divergence theorem: the sum of signed tetrahedra to the origin) · bounds(mesh)
 *   readUrdfGeometry(text, files) → {links: Map(link → [{use: 'collision' | 'visual', origin: {R, p}, mesh, source}]), problems}
 *        files: Map(file name → Uint8Array | string). A mesh is found by the last part of its path (package://x/meshes/arm.stl → arm.stl).
 *        Only STL meshes are read (COLLADA and OBJ are named as problems).
 * DOM-free. Imports lib/motion for the XML reader and the rotation maths.
 */
import { parseXml } from '../motion/urdf.js';
import { rpy } from '../motion/math.js';
import { msg } from './msgs.js';

export function box(size) {
  const [x, y, z] = size.map((v) => v / 2);
  const pos = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
  return { pos, tri: [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]] };
}
export function cylinder(r, len, n = 24) {
  const pos = [], tri = [], h = len / 2;
  for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; pos.push([r * Math.cos(a), r * Math.sin(a), -h], [r * Math.cos(a), r * Math.sin(a), h]); }
  const cb = pos.push([0, 0, -h]) - 1, ct = pos.push([0, 0, h]) - 1;
  for (let i = 0; i < n; i++) { const a = 2 * i, b = 2 * ((i + 1) % n); tri.push([a, b, b + 1], [a, b + 1, a + 1], [cb, b, a], [ct, a + 1, b + 1]); }
  return { pos, tri };
}
export function sphere(r, n = 16) {
  const pos = [[0, 0, r]], tri = [], rings = Math.max(2, n >> 1);
  for (let j = 1; j < rings; j++) { const t = (Math.PI * j) / rings; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; pos.push([r * Math.sin(t) * Math.cos(a), r * Math.sin(t) * Math.sin(a), r * Math.cos(t)]); } }
  const south = pos.push([0, 0, -r]) - 1, at = (j, i) => 1 + (j - 1) * n + (i % n);
  for (let i = 0; i < n; i++) { tri.push([0, at(1, i), at(1, i + 1)], [south, at(rings - 1, i + 1), at(rings - 1, i)]); for (let j = 1; j < rings - 1; j++) tri.push([at(j, i), at(j + 1, i), at(j + 1, i + 1)], [at(j, i), at(j + 1, i + 1), at(j, i + 1)]); }
  return { pos, tri };
}
export function transformed(mesh, T, scale = [1, 1, 1]) {
  const R = T.R, p = T.p;
  return { pos: mesh.pos.map((v0) => { const v = [v0[0] * scale[0], v0[1] * scale[1], v0[2] * scale[2]]; return [p[0] + R[0] * v[0] + R[1] * v[1] + R[2] * v[2], p[1] + R[3] * v[0] + R[4] * v[1] + R[5] * v[2], p[2] + R[6] * v[0] + R[7] * v[1] + R[8] * v[2]]; }), tri: mesh.tri };
}
export function volume(mesh) {
  let v = 0;
  for (const [i, j, k] of mesh.tri) { const a = mesh.pos[i], b = mesh.pos[j], c = mesh.pos[k]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return v / 6;
}
export function bounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const v of mesh.pos) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]); }
  return { min, max };
}
export function merged(meshes) {
  const pos = [], tri = [];
  for (const m of meshes) { const o = pos.length; for (const v of m.pos) pos.push(v); for (const t of m.tri) tri.push([t[0] + o, t[1] + o, t[2] + o]); }
  return { pos, tri };
}

const MAX_TRIANGLES = 2_000_000;
function weld(corners) {
  const index = new Map(), pos = [], tri = [];
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const t = [];
    for (let k = 0; k < 3; k++) { const v = corners[i + k], key = v[0] + ',' + v[1] + ',' + v[2]; let id = index.get(key); if (id === undefined) { id = pos.push(v) - 1; index.set(key, id); } t.push(id); }
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tri.push(t);
  }
  return { pos, tri };
}
export function readStl(data) {
  const problems = [];
  let bytes = null, text = null;
  if (typeof data === 'string') text = data; else bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes) {
    const n = bytes.length >= 84 ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true) : -1;
    if (n >= 0 && 84 + n * 50 === bytes.length) {   // binary: an 80-byte header, a count, then 50 bytes per triangle
      if (n > MAX_TRIANGLES) return { mesh: { pos: [], tri: [] }, problems: [msg('rcell.stl.large', { n, max: MAX_TRIANGLES })] };
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), corners = [];
      for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 3; k++) corners.push([dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)]); }
      if (corners.some((v) => !v.every(Number.isFinite))) problems.push(msg('rcell.stl.nan'));
      return { mesh: weld(corners), problems };
    }
    text = new TextDecoder().decode(bytes);
  }
  if (!/^\s*solid\b/i.test(text)) return { mesh: { pos: [], tri: [] }, problems: [msg('rcell.stl.notstl')] };
  const corners = []; const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g; let m;
  while ((m = re.exec(text))) { corners.push([Number(m[1]), Number(m[2]), Number(m[3])]); if (corners.length > MAX_TRIANGLES * 3) break; }
  if (corners.length % 3) problems.push(msg('rcell.stl.corners'));
  return { mesh: weld(corners), problems };
}
export function writeStl(mesh, name = 'CadCraft') {
  const out = new Uint8Array(84 + mesh.tri.length * 50), dv = new DataView(out.buffer);
  for (let i = 0; i < Math.min(79, name.length); i++) out[i] = name.charCodeAt(i) & 0x7f;
  dv.setUint32(80, mesh.tri.length, true);
  mesh.tri.forEach((t, i) => {
    const a = mesh.pos[t[0]], b = mesh.pos[t[1]], c = mesh.pos[t[2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const o = 84 + i * 50; [n, a, b, c].forEach((w, k) => { for (let q = 0; q < 3; q++) dv.setFloat32(o + k * 12 + q * 4, w[q], true); });
  });
  return out;
}

const nums = (s, n, d) => { if (s === undefined) return d; const v = String(s).trim().split(/\s+/).map(Number); return v.length === n && v.every(Number.isFinite) ? v : null; };
export function readUrdfGeometry(text, files = new Map()) {
  const links = new Map(), problems = [];
  let doc; try { doc = parseXml(text); } catch (e) { return { links, problems: [msg('rcell.geom.unread', { reason: e.message })] }; }
  if (!doc || doc.tag !== 'robot') return { links, problems: [msg('rcell.geom.norobot')] };
  const byName = new Map(); for (const [k, v] of files) byName.set(String(k).split(/[\\/]/).pop().toLowerCase(), v);
  for (const el of doc.children) {
    if (el.tag !== 'link' || !el.attrs.name) continue;
    const shapes = [];
    for (const part of el.children) {
      if (part.tag !== 'collision' && part.tag !== 'visual') continue;
      const where = msg('rcell.geom.where', { name: el.attrs.name, part: part.tag }), o = part.children.find((c) => c.tag === 'origin'), g = part.children.find((c) => c.tag === 'geometry'), s = g && g.children[0];
      const xyz = nums(o && o.attrs.xyz, 3, [0, 0, 0]), ang = nums(o && o.attrs.rpy, 3, [0, 0, 0]);
      if (!xyz || !ang) { problems.push(msg('rcell.geom.origin', { where })); continue; }
      if (!s) { problems.push(msg('rcell.geom.noshape', { where })); continue; }
      const origin = { R: rpy(ang[0], ang[1], ang[2]), p: xyz }; let mesh = null, source = s.tag;
      if (s.tag === 'box') { const z = nums(s.attrs.size, 3, null); if (z && z.every((v) => v > 0)) mesh = box(z); else problems.push(msg('rcell.geom.box', { where })); }
      else if (s.tag === 'cylinder') { const r = Number(s.attrs.radius), l = Number(s.attrs.length); if (r > 0 && l > 0) mesh = cylinder(r, l); else problems.push(msg('rcell.geom.cylinder', { where })); }
      else if (s.tag === 'sphere') { const r = Number(s.attrs.radius); if (r > 0) mesh = sphere(r); else problems.push(msg('rcell.geom.sphere', { where })); }
      else if (s.tag === 'mesh') {
        const file = String(s.attrs.filename || ''), base = file.split(/[\\/]/).pop(), sc = nums(s.attrs.scale, 3, [1, 1, 1]) || [1, 1, 1]; source = base;
        if (!/\.stl$/i.test(base)) problems.push(msg('rcell.geom.mesh.notstl', { where, file: base }));
        else if (!byName.has(base.toLowerCase())) problems.push(msg('rcell.geom.mesh.missing', { where, file: base }));
        else { const r = readStl(byName.get(base.toLowerCase())); for (const q of r.problems) problems.push(msg('rcell.geom.mesh.problem', { where, file: base, reason: q })); if (r.mesh.tri.length) mesh = transformed(r.mesh, { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 0] }, sc); }
      } else problems.push(msg('rcell.geom.shape', { where, tag: s.tag }));
      if (mesh) shapes.push({ use: part.tag, origin, mesh, source });
    }
    links.set(el.attrs.name, shapes);
  }
  return { links, problems };
}
