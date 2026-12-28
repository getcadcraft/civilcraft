/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view-lines-models.mjs (0.16 MW.1815): the models the view-time benchmark measures. A square grid of cells, each a box and a cylinder
 * standing on the ground (32 faces a cell), heights from the cell's place, no random numbers: the same model every run and every machine.
 * The cells are built into one block of 25 (800 faces), a component placed over and over: 13, 125 and 625 objects. (A model of tens of
 * thousands of separate objects is slow in the app's own window whatever the view maker does.) Used by bench-view-lines.mjs and
 * browser-view-lines-mw975.mjs.
 */
export const SIZES = { small: 10000, medium: 100000, large: 500000 };
const T = (x, y, z, sz) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, sz, 0, x, y, z, 1];

const BLOCK = 5;   // cells along a side of one block: 25 cells, 800 faces, one mesh

/** One mesh of BLOCK × BLOCK cells, each a box and a cylinder standing on the ground. */
function blockMesh(P) {
  const box = P.makePrimitive('cube', { size: 1 }), cyl = P.makePrimitive('cylinder', { r: 0.35, h: 1, segs: 24 });
  const pts = [], counts = [], corners = [];
  const add = (mesh, x, y, sz) => {
    const base = pts.length / 3, cs = [];
    for (let v = 0; v < mesh.nv; v++) pts.push(mesh.P[v * 3] + x, mesh.P[v * 3 + 1] + y, mesh.P[v * 3 + 2] * sz);
    for (let f = 0; f < mesh.nf; f++) {
      cs.length = 0; mesh.faceCorners(f, cs);
      counts.push(cs.length); for (const h of cs) corners.push(base + mesh.hV[h]);
    }
  };
  for (let i = 0; i < BLOCK * BLOCK; i++) {
    const x = (i % BLOCK) * 2.4, y = Math.floor(i / BLOCK) * 2.4;
    add(box, x, y, 1 + ((i * 7) % 5) / 4);
    add(cyl, x + 1.1, y + 0.4, 1 + ((i * 3) % 4) / 3);
  }
  const out = new box.constructor();
  out._bulk(Float64Array.from(pts), pts.length / 3, Int32Array.from(counts), Int32Array.from(corners));
  return out;
}

/** A model of about `faces` faces: one block placed over and over. M = model.js, P = mesh/primitives.js. */
export function benchModel(M, P, faces) {
  const blocks = Math.round(faces / (32 * BLOCK * BLOCK)), side = Math.ceil(Math.sqrt(blocks)), step = BLOCK * 2.4;
  const m = new M.Model();
  m.change('build', (x) => {
    const def = x.newMeshDef(blockMesh(P), 'Block');
    for (let i = 0; i < blocks; i++) x.place(x.root, def.id, T((i % side) * step, Math.floor(i / side) * step, 0, 1));
  });
  return m;
}

/** The two views measured: isometric (from the front right, above) and front. */
export function benchViews(model) {
  const b = model.bbox(), c = [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);
  const d = 4 * Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], 10);
  const cam = (dir) => ({ eye: c.map((v, i) => v + dir[i] * d), target: c, fov: 35, persp: false });
  return { iso: cam([1, -1, Math.SQRT2 * Math.tan(Math.atan(Math.SQRT1_2))]), front: cam([0, -1, 0]) };
}
