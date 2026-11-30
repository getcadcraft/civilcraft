/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gridmesh.js: a cut grid made into a clean triangle mesh (0.12.1 DOME.13, lane fe3-mesh). Host-free.
 * surface.js `walk` clips a (u, s) grid along the zero line of a mask (kept where the mask is >= 0, u periodic: the last column equals the first). Crossings near a grid vertex make needle
 * facets that wreck the conditioning of the stiffness matrix: any facet of a cut cell whose shortest side is under 15 % of its longest, or whose height over its longest side is
 * under 10 % of it, has that side collapsed onto the grid vertex (as mesh.js does for the dome). `posOf(u, s)` gives the point in space.
 * → { n, pos (3 n), u, v, cut (1 = made by a crossing), tris (3 m node ids), ngridUsed }.
 */
import { walk } from '../surface.js';

export function gridMesh(nodesU, rows, mask, posOf) {
  const dom = walk(nodesU, rows, mask, true), nuD = dom.nu, nsD = dom.ns, ngrid = dom.ngrid, nv = dom.VU.length, gid = (i, j) => (i % nuD) * (nsD + 1) + j;
  const tr = [];
  for (let k = 0; k < dom.full.length; k += 2) { const i = dom.full[k], j = dom.full[k + 1], c00 = gid(i, j), c10 = gid(i + 1, j), c11 = gid(i + 1, j + 1), c01 = gid(i, j + 1); tr.push(c00, c10, c11, c00, c11, c01); }
  const cutStart = tr.length;
  for (let k = 0; k < dom.tris.length; k++) tr.push(dom.tris[k]);
  const usedV = new Uint8Array(nv); for (let k = 0; k < tr.length; k++) usedV[tr[k]] = 1;
  const pos = new Float64Array(3 * nv), grp = new Int32Array(nv); for (let i = 0; i < nv; i++) grp[i] = i;
  for (let id = 0; id < nv; id++) if (usedV[id]) { const p = posOf(dom.VU[id], dom.VS[id]); pos[3 * id] = p[0]; pos[3 * id + 1] = p[1]; pos[3 * id + 2] = p[2]; }
  const rootOf = (i) => { while (grp[i] !== i) { grp[i] = grp[grp[i]]; i = grp[i]; } return i; };
  const nd = (a, b) => Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]);
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (let k = cutStart; k < tr.length; k += 3) {
      const ids = [rootOf(tr[k]), rootOf(tr[k + 1]), rootOf(tr[k + 2])];
      if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
      const L = [nd(ids[0], ids[1]), nd(ids[1], ids[2]), nd(ids[2], ids[0])], mx = Math.max(...L);
      let w = 0; for (let i = 1; i < 3; i++) if (L[i] < L[w]) w = i;
      const [a0, b0, c0] = ids, ux = pos[3 * b0] - pos[3 * a0], uy = pos[3 * b0 + 1] - pos[3 * a0 + 1], uz = pos[3 * b0 + 2] - pos[3 * a0 + 2], vx = pos[3 * c0] - pos[3 * a0], vy = pos[3 * c0 + 1] - pos[3 * a0 + 1], vz = pos[3 * c0 + 2] - pos[3 * a0 + 2];
      const hgt = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / mx;
      if (L[w] >= 0.15 * mx && hgt >= 0.1 * mx) continue;
      let a = ids[w], b = ids[(w + 1) % 3];
      if (a >= ngrid && b < ngrid) [a, b] = [b, a];
      if (a < ngrid && b < ngrid && L[w] >= 0.15 * mx) continue;
      grp[b] = a; changed = true;
    }
    if (!changed) break;
  }
  const remap = new Int32Array(nv).fill(-1); let n = 0;
  for (let id = 0; id < nv; id++) if (usedV[id] && rootOf(id) === id) remap[id] = n++;
  const P = new Float64Array(3 * n), U = new Float64Array(n), V = new Float64Array(n), cut = new Uint8Array(n);
  for (let id = 0; id < nv; id++) if (remap[id] >= 0) { const m = remap[id]; P.set([pos[3 * id], pos[3 * id + 1], pos[3 * id + 2]], 3 * m); U[m] = dom.VU[id]; V[m] = dom.VS[id]; cut[m] = id >= ngrid ? 1 : 0; }
  // a vertex collapsed onto another passes on that it came from a crossing (the survivor stays a grid vertex when it was one: its own flag)
  const tris = [];
  for (let k = 0; k < tr.length; k += 3) { const a = remap[rootOf(tr[k])], b = remap[rootOf(tr[k + 1])], c = remap[rootOf(tr[k + 2])]; if (a === b || b === c || a === c) continue; tris.push(a, b, c); }
  // the survivors' flags: whether ANY member of the group was a crossing
  const anyCut = new Uint8Array(n); for (let id = 0; id < nv; id++) if (usedV[id] && id >= ngrid) anyCut[remap[rootOf(id)]] = 1;
  return { n, pos: P, u: U, v: V, cut, anyCut, tris: Int32Array.from(tris), dom, remapOf: (id) => remap[rootOf(id)], vertexCount: nv };
}
