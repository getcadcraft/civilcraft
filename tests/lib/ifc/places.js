/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; an app words what it shows. */
/**
 * places.js — where an added model or point cloud sits beside the model it is opened with, and the record of it kept in that model. DOM-free.
 *
 * A place is { x, y, z (meters), turn (degrees, counterclockwise in plan) } in the host's coordinates (Z up):
 *   p_host = T(x, y, z) · Rz(turn) · p_added        (p_added: the added file's own coordinates, in meters; the turn is about its own origin)
 *
 * The record is one IfcText per added file in the project's property set CadCraft_Places, named "<kind>:<file name>", holding JSON
 * { file, kind: 'model' | 'cloud', size, hash, x, y, z, turn, tilt?: [ax, ay], by: 'typed' | 'points' | 'map' | 'none' }.
 *
 *   matOf(place) → column-major 4 × 4            placeOfMat(M) → place (the turn about Z and the move of a rigid matrix)
 *   turnAbout(place, deg, [cx, cy, cz]) → place  turn a placed model about a point given in host coordinates
 *   fromTwoPoints([[a0, b0], [a1, b1]]) → place  a = a point as it is now (host coordinates), b = where it goes: the change to apply
 *   compose(a, b) → place (b first, then a)      invert(a) → place
 *   hashOf(bytes) → 16 hex digits of the first megabyte
 *   recordName(rec) · packRecord(rec) → text     parseRecords({ name: text }) → [records]
 *   findRecord(records, { name, size, hash, kind }) → { record, changed } | null
 */
export const PLACES_PSET = 'CadCraft_Places';
export const HASH_BYTES = 1048576;
export const ZERO = Object.freeze({ x: 0, y: 0, z: 0, turn: 0 });

const rad = (d) => d * Math.PI / 180;
const round = (v) => { const r = Math.round(v * 1e9) / 1e9; return r === 0 ? 0 : r; };
const norm = (d) => { let a = d % 360; if (a > 180) a -= 360; if (a <= -180) a += 360; return round(a); };

export function matOf(p) {
  const c = Math.cos(rad(p.turn || 0)), s = Math.sin(rad(p.turn || 0));
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, p.x || 0, p.y || 0, p.z || 0, 1];
}
export const placeOfMat = (M) => ({ x: round(M[12]), y: round(M[13]), z: round(M[14]), turn: norm(Math.atan2(M[1], M[0]) * 180 / Math.PI) });

const rot = (deg, x, y) => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [c * x - s * y, s * x + c * y]; };

export function compose(a, b) {
  const [x, y] = rot(a.turn || 0, b.x || 0, b.y || 0);
  return { x: round(x + (a.x || 0)), y: round(y + (a.y || 0)), z: round((a.z || 0) + (b.z || 0)), turn: norm((a.turn || 0) + (b.turn || 0)) };
}
export function invert(a) {
  const [x, y] = rot(-(a.turn || 0), -(a.x || 0), -(a.y || 0));
  return { x: round(x), y: round(y), z: round(-(a.z || 0)), turn: norm(-(a.turn || 0)) };
}
export function turnAbout(p, deg, c) {
  const [x, y] = rot(deg, p.x - c[0], p.y - c[1]);
  return { x: round(c[0] + x), y: round(c[1] + y), z: p.z, turn: norm(p.turn + deg) };
}
export function fromTwoPoints([[a0, b0], [a1, b1]]) {
  const from = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]), to = Math.atan2(b1[1] - b0[1], b1[0] - b0[0]);
  const turn = norm((to - from) * 180 / Math.PI);
  const [x, y] = rot(turn, a0[0], a0[1]);
  return { x: round(b0[0] - x), y: round(b0[1] - y), z: round(b0[2] - a0[2]), turn };
}

/** FNV-1a, two lanes, over the first megabyte: enough to say "this is not the file that was placed". */
export function hashOf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const n = Math.min(u.length, HASH_BYTES);
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (let i = 0; i < n; i++) {
    a = Math.imul(a ^ u[i], 0x01000193);
    b = Math.imul(b ^ u[i] ^ (i & 255), 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export const recordName = (r) => (r.kind === 'cloud' ? 'cloud' : 'model') + ':' + String(r.file).slice(0, 200);
export function packRecord(r) {
  const out = { file: String(r.file), kind: r.kind === 'cloud' ? 'cloud' : 'model', size: r.size || 0, hash: r.hash || '', x: round(r.x), y: round(r.y), z: round(r.z), turn: norm(r.turn || 0), by: r.by || 'typed' };
  if (r.tilt) out.tilt = [round(r.tilt[0]), round(r.tilt[1])];
  if (r.up) out.up = String(r.up);
  if (r.angle !== undefined) out.angle = round(r.angle);   // a cloud: which way is up and the angle it was given
  if (r.scale && r.scale !== 1) out.scale = round(r.scale);
  return JSON.stringify(out);
}
export function parseRecords(props) {
  const out = [];
  for (const [name, text] of Object.entries(props || {})) {
    if (!/^(model|cloud):/.test(name) || !text) continue;
    let r = null;
    try { r = JSON.parse(text); } catch (e) { continue; }
    if (!r || typeof r.file !== 'string' || ![r.x, r.y, r.z, r.turn].every(Number.isFinite)) continue;
    if (r.tilt && !(Array.isArray(r.tilt) && r.tilt.length === 2 && r.tilt.every(Number.isFinite))) delete r.tilt;
    out.push({ ...r, kind: name.startsWith('cloud:') ? 'cloud' : 'model' });
  }
  return out;
}
export function findRecord(records, { name, size = null, hash = null, kind = 'model' }) {
  const r = (records || []).find((x) => x.kind === kind && x.file.toLowerCase() === String(name).toLowerCase());
  if (!r) return null;
  return { record: r, changed: !!((r.hash && hash && r.hash !== hash) || (r.size && size !== null && r.size !== size)) };
}
