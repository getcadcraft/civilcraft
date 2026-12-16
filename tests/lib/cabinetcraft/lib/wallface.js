/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wallface.js — one face of a model's straight wall as a line cabinets can stand on. DOM-free, pure, millimetres in the level's plan.
 *
 *   faceOf(wall, { right }) → { o, u, n, length }   wall = { a, b, t }; the face on the left of a → b, or (right) the other one. u runs so that n (out of the
 *                                                  wall, into the room) is u turned a quarter left, so nothing placed on it comes out mirrored.
 *   faceParam(face, right, s) → the place on the face of a distance s along the wall from its first end (a)
 *   wallBlocks(face, wall, walls) → [{ x0, x1, kind: 'wall' }]   other walls that stand on this face (junctions and corners)
 *   openingBlocks(face, openings) → [{ x0, x1, zLo, zHi, kind, name }]   openings = [{ a, b, sill, height, kind, name }] of this wall
 */
export function faceOf(wall, { right = false } = {}) {
  const s = right ? wall.b : wall.a, e = right ? wall.a : wall.b;
  const dx = e[0] - s[0], dy = e[1] - s[1], length = Math.hypot(dx, dy);
  if (!(length > 0)) return null;
  const u = [dx / length, dy / length], n = [-u[1], u[0]];
  const h = (Number(wall.t) || 0) / 2;
  return { o: [s[0] + n[0] * h, s[1] + n[1] * h], u, n, length };
}

export const faceParam = (face, right, s) => (right ? face.length - s : s);

const local = (face, p) => [(p[0] - face.o[0]) * face.u[0] + (p[1] - face.o[1]) * face.u[1], (p[0] - face.o[0]) * face.n[0] + (p[1] - face.o[1]) * face.n[1]];

export function wallBlocks(face, wall, walls) {
  const out = [];
  const reach = (Number(wall.t) || 0) / 2;
  for (const w of walls) {
    if (w === wall || (w.guid && w.guid === wall.guid)) continue;
    const p = local(face, w.a), q = local(face, w.b);
    const hw = (Number(w.t) || 0) / 2;
    // it must come out of this face (one end clearly in front) and touch the wall (the other end on it or behind its face)
    if (Math.max(p[1], q[1]) <= 1 || Math.min(p[1], q[1]) > hw + 1 || Math.min(p[1], q[1]) < -2 * reach - hw - 1) continue;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const sin = len ? Math.abs(q[1] - p[1]) / len : 0;
    if (sin < 0.2) continue;
    const t = (0 - p[1]) / (q[1] - p[1]);   // where its centre line meets the face
    const x = p[0] + (q[0] - p[0]) * t, half = hw / sin;
    if (x + half <= 0.5 || x - half >= face.length - 0.5) continue;
    out.push({ x0: x - half, x1: x + half, kind: 'wall' });
  }
  return out;
}

export function openingBlocks(face, openings) {
  return openings.map((o) => {
    const a = local(face, o.a)[0], b = local(face, o.b)[0];
    const sill = Number(o.sill) || 0;
    return { x0: Math.min(a, b), x1: Math.max(a, b), zLo: sill, zHi: sill + (Number(o.height) || 0), kind: o.kind === 'window' ? 'window' : 'door', name: String(o.name || o.typeName || '').slice(0, 40) };
  });
}
