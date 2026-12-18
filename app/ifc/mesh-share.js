/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its errors are English (an app translates what it shows). */
/**
 * mesh-share.js — shared shapes: a repeated element's geometry is kept once, in its own frame, with one 4x4 per placement.
 * Items a file shares through a representation map arrive under one geometry id; identical geometry written out again and again
 * is found by the content of the arrays (two 32-bit hashes and the lengths). Used by mesh-worker.js (opt-in `share`) and by an
 * app's own streaming pass. No DOM.
 *
 *   const share = makeSharer();
 *   const { shape, isNew } = share(geometryId, verts, idx);   verts x y z nx ny nz per vertex, local frame
 *   shape = { sid, pos, nrm (Float32Array x y z), idx (Uint32Array) }     arrays are copies; filled when isNew
 *   placeShape(shape, m) → { pos, nrm }                        placed by the column-major 4x4 m (positions; normals turned, unit length)
 */

export function makeSharer() {
  const byId = new Map(), byHash = new Map();
  let next = 0;
  return (gid, verts, idx) => {
    let shape = byId.get(gid);
    if (shape) return { shape, isNew: false };
    const u = new Uint32Array(verts.buffer, verts.byteOffset, verts.length);
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < u.length; i++) { a = Math.imul(a ^ u[i], 0x01000193); b = Math.imul(b ^ u[i], 0x85ebca6b) ^ (b >>> 13); }
    for (let i = 0; i < idx.length; i++) { a = Math.imul(a ^ idx[i], 0x01000193); b = Math.imul(b ^ idx[i], 0x85ebca6b) ^ (b >>> 13); }
    const key = verts.length + ':' + idx.length + ':' + (a >>> 0) + ':' + (b >>> 0);
    shape = byHash.get(key);
    if (shape) { byId.set(gid, shape); return { shape, isNew: false }; }
    const nv = verts.length / 6, pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
    for (let i = 0, j = 0; i < verts.length; i += 6, j += 3) {
      pos[j] = verts[i]; pos[j + 1] = verts[i + 1]; pos[j + 2] = verts[i + 2];
      nrm[j] = verts[i + 3]; nrm[j + 1] = verts[i + 4]; nrm[j + 2] = verts[i + 5];
    }
    shape = { sid: next++, pos, nrm, idx: Uint32Array.from(idx) };
    byHash.set(key, shape); byId.set(gid, shape);
    return { shape, isNew: true };
  };
}

/** The same arithmetic, in the same order, as mesh-worker.js place() and BimCraft's appendGeometry, so the Float32 values are identical. */
export function placeShape(shape, m, o = 0) {
  const P = shape.pos, N = shape.nrm, pos = new Float32Array(P.length), nrm = new Float32Array(N.length);
  placeInto(P, N, m, o, pos, nrm, 0);
  return { pos, nrm };
}

/** Write the placed vertices into pos / nrm from vertex `at`; the matrix is m[o … o + 15]. */
export function placeInto(P, N, m, o, pos, nrm, at) {
  const m0 = m[o], m1 = m[o + 1], m2 = m[o + 2], m4 = m[o + 4], m5 = m[o + 5], m6 = m[o + 6], m8 = m[o + 8], m9 = m[o + 9], m10 = m[o + 10], m12 = m[o + 12], m13 = m[o + 13], m14 = m[o + 14];
  for (let j = 0, k = at * 3; j < P.length; j += 3, k += 3) {
    const x = P[j], y = P[j + 1], z = P[j + 2];
    pos[k] = m0 * x + m4 * y + m8 * z + m12;
    pos[k + 1] = m1 * x + m5 * y + m9 * z + m13;
    pos[k + 2] = m2 * x + m6 * y + m10 * z + m14;
    if (!nrm) continue;
    const nx = N[j], ny = N[j + 1], nz = N[j + 2];
    const tx = m0 * nx + m4 * ny + m8 * nz, ty = m1 * nx + m5 * ny + m9 * nz, tz = m2 * nx + m6 * ny + m10 * nz;
    const l = Math.hypot(tx, ty, tz) || 1;
    nrm[k] = tx / l; nrm[k + 1] = ty / l; nrm[k + 2] = tz / l;
  }
}
