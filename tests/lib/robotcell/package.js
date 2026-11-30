/* SPDX-License-Identifier: Apache-2.0 */
/**
 * package.js — read a person's own robot package (0.12 EC.19.2): a folder of files as ROS-style robot descriptions are shipped: URDF files, their meshes
 * named `package://<package>/<path>` (or a relative path), `package.xml`, and a MoveIt-style `joint_limits.yaml`. No maker's files are bundled with CadCraft;
 * the person picks their own folder.
 *
 *   readPackage(files) → { name, robots: [{file, name, xacro, joints, meshes: [{uri, found, kind}]}], limits: {joint: {velocity?, acceleration?}}, problems }
 *        files: Map(path → bytes | text) (a folder's files with paths relative to its top, as the browser gives them)
 *   loadPackageCell(files, urdfPath, opts) → { cell, problems, limits }     the URDF with every mesh resolved by path (two meshes with the same file name in
 *        different folders stay different), STL and OBJ read; joint accelerations from joint_limits.yaml set the cell's joint acceleration (the smallest)
 *   parseJointLimitsYaml(text) → {joint: {velocity?, acceleration?}}        the small subset such files use (a mapping of joint name to has_*_limits / max_*)
 *   readObj(text) → {pos, tri}                                               vertices and faces (polygons fan-triangulated); no materials, no normals
 *
 * Not done, and said so: xacro files are NOT expanded (a macro language: expand them to URDF first); COLLADA (.dae) meshes are not read; the maker's
 * controller (its blending, its exact acceleration profile) is theirs, so the times are ours, not "controller accurate": that needs the maker's own simulator.
 */
import { readUrdf } from '../motion/urdf.js';
import { parseXml } from '../motion/urdf.js';
import { problem } from '../motion/math.js';
import { loadCell } from './cell.js';
import { writeStl } from './geom.js';
import { msg } from './msgs.js';

const text = (v) => (typeof v === 'string' ? v : new TextDecoder().decode(v));
const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');

export function readObj(src) {
  const pos = [], tri = [];
  for (const line of String(src).split(/\r?\n/)) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'v') pos.push([Number(w[1]), Number(w[2]), Number(w[3])]);
    else if (w[0] === 'f') {
      const idx = w.slice(1).map((s) => { const n = parseInt(s.split('/')[0], 10); return n < 0 ? pos.length + n : n - 1; });
      for (let k = 1; k + 1 < idx.length; k++) tri.push([idx[0], idx[k], idx[k + 1]]);
    }
  }
  return { pos: pos.map((v) => (v.every(Number.isFinite) ? v : [0, 0, 0])), tri: tri.filter((t) => t.every((i) => i >= 0 && i < pos.length)) };
}

export function parseJointLimitsYaml(src) {
  const out = {}; let inside = false, cur = null;
  for (const raw of String(src).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').replace(/\s+$/, ''); if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length, m = /^\s*([A-Za-z0-9_.\-]+)\s*:\s*(.*)$/.exec(line); if (!m) continue;
    if (indent === 0) { inside = m[1] === 'joint_limits'; cur = null; continue; }
    if (!inside) continue;
    if (m[2] === '') { cur = m[1]; out[cur] = out[cur] || {}; continue; }
    if (!cur) continue;
    const v = m[2].trim();
    if (m[1] === 'max_velocity' && Number(v) > 0) out[cur].velocity = Number(v);
    if (m[1] === 'max_acceleration' && Number(v) > 0) out[cur].acceleration = Number(v);
    if (m[1] === 'has_acceleration_limits' && v === 'false') out[cur].accelerationOff = true;
  }
  return out;
}

/** Find the file a mesh uri names: package://pkg/a/b.stl → the path ending in a/b.stl (the longest match wins), else a relative path from the URDF's folder. */
function resolve(uri, urdfPath, paths) {
  const u = norm(uri.replace(/^package:\/\/[^/]+\//, '').replace(/^file:\/\//, '')), lower = new Map(paths.map((p) => [p.toLowerCase(), p]));
  const rel = norm(urdfPath.split('/').slice(0, -1).concat(u).join('/'));
  if (lower.has(rel.toLowerCase())) return lower.get(rel.toLowerCase());
  const hits = paths.filter((p) => p.toLowerCase() === u.toLowerCase() || p.toLowerCase().endsWith('/' + u.toLowerCase()));
  if (hits.length) return hits.sort((a, b) => a.length - b.length)[0];
  const base = u.split('/').pop().toLowerCase(), same = paths.filter((p) => p.toLowerCase().split('/').pop() === base);
  return same.length === 1 ? same[0] : null;
}

export function readPackage(files) {
  const map = new Map([...files].map(([k, v]) => [norm(k), v])), paths = [...map.keys()], problems = [], robots = [];
  let name = '';
  const pk = paths.find((p) => /(^|\/)package\.xml$/i.test(p));
  if (pk) { try { const d = parseXml(text(map.get(pk))); const n = d && d.children.find((c) => c.tag === 'name'); name = n ? n.text.trim() : ''; } catch (e) { problems.push(problem('robotcell.pkg.xml', 'warning', msg('rcell.package.xml', { reason: e.message }))); } }
  let limits = {};
  for (const p of paths.filter((q) => /joint_limits\.ya?ml$/i.test(q))) limits = { ...limits, ...parseJointLimitsYaml(text(map.get(p))) };
  for (const p of paths.filter((q) => /\.(urdf|xacro)$/i.test(q) || /\.urdf\.xacro$/i.test(q))) {
    const src = text(map.get(p)), xacro = /\.xacro$/i.test(p) || /xmlns:xacro|<xacro:/.test(src);
    if (xacro) { robots.push({ file: p, name: null, xacro: true, joints: 0, meshes: [] }); problems.push(problem('robotcell.pkg.xacro', 'warning', msg('rcell.package.xacro', { file: p }))); continue; }
    const r = readUrdf(src), meshes = [];
    for (const m of src.matchAll(/<mesh\b[^>]*\bfilename\s*=\s*"([^"]+)"/g)) {
      const found = resolve(m[1], p, paths), kind = (m[1].split('.').pop() || '').toLowerCase();
      meshes.push({ uri: m[1], found, kind });
    }
    robots.push({ file: p, name: r.robot ? r.robot.name : null, xacro: false, joints: r.robot ? r.robot.dof : 0, meshes });
    if (!r.robot) problems.push(problem('robotcell.pkg.urdf', 'error', msg('rcell.package.urdf', { file: p, reason: r.problems[0] ? r.problems[0].text : msg('rcell.package.notrobot') })));
  }
  if (!robots.length) problems.push(problem('robotcell.pkg.none', 'error', msg('rcell.package.none')));
  return { name, robots, limits, problems };
}

export function loadPackageCell(files, urdfPath, opts = {}) {
  const map = new Map([...files].map(([k, v]) => [norm(k), v])), paths = [...map.keys()], pkg = readPackage(files), problems = [...pkg.problems];
  const path = norm(urdfPath), src = map.has(path) ? text(map.get(path)) : null;
  if (src === null) return { cell: null, problems: [...problems, problem('robotcell.pkg.missing', 'error', msg('rcell.package.missing', { file: urdfPath }))], limits: pkg.limits };
  const aliased = new Map(); let n = 0;
  const rewritten = src.replace(/(<mesh\b[^>]*\bfilename\s*=\s*)"([^"]+)"/g, (all, pre, uri) => {
    const f = resolve(uri, path, paths);
    if (!f) { problems.push(problem('robotcell.pkg.mesh', 'warning', msg('rcell.package.mesh', { uri }))); return all; }
    const kind = f.split('.').pop().toLowerCase(), alias = 'mesh' + (n++) + '.stl';
    if (kind === 'stl') aliased.set(alias, map.get(f));
    else if (kind === 'obj') { const m = readObj(text(map.get(f))); if (!m.tri.length) { problems.push(problem('robotcell.pkg.mesh', 'warning', msg('rcell.package.noface', { file: f }))); return all; } aliased.set(alias, writeStl(m)); }
    else { problems.push(problem('robotcell.pkg.format', 'warning', msg('rcell.package.format', { file: f, kind }))); return all; }
    return pre + '"' + alias + '"';
  });
  const r = loadCell(rewritten, aliased, opts);
  for (const p of r.problems) problems.push(p);
  if (r.cell) {
    const acc = Object.entries(pkg.limits).filter(([j, v]) => v.acceleration && r.cell.robot.names.includes(j)).map(([, v]) => v.acceleration);
    if (acc.length) { r.cell.jointAccel = Math.min(...acc); problems.push(problem('robotcell.pkg.accel', 'note', msg('rcell.package.accel', { value: r.cell.jointAccel }))); }
    else problems.push(problem('robotcell.pkg.noaccel', 'note', msg('rcell.package.noaccel', { value: r.cell.jointAccel })));
  }
  return { cell: r.cell, problems, limits: pkg.limits };
}
