/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: every string here is written into the file (FBX node and property names), never shown to a person. */
/**
 * fbx-write.js (cc-fbx) — meshes, materials and a node tree as an FBX binary file, version 7.4 (7400) (0.13 ORS5.2, lane mw-fbx).
 * DOM-free, no dependencies, no third-party code: written from the shape of the files themselves (our own reader's description in
 * modelcraft/dev/io/fbx-parse.js is the byte layout) and from the meaning of the names our reader uses. Shared by ModelCraft,
 * PartCraft and BimCraft: canonical copy here, `node tools/fbx/sync.mjs` copies it byte for byte into each app.
 *
 *   writeFbx(scene, opts?) → { bytes: Uint8Array, report }
 *
 *   scene = {
 *     name,                                    // the document's name (Documents > Document, and the root node when you want one)
 *     up: 'Z' | 'Y',                           // the axis the scene's own coordinates point up (default 'Y')
 *     unit: { name, cm },                      // the document's unit and its length in centimetres (default metres: cm 100)
 *     materials: [{ id, name, color: [r,g,b] (0..1, as shown, sRGB), opacity? (0..1, default 1),
 *                   textures?: [{ slot: 'DiffuseColor' | 'NormalMap' | 'AmbientColor' (occlusion), image: an image id, uvSet? }] }],
 *     images?: [{ id, name (a file name), bytes (Uint8Array) }],   // written inside the file (Video Content) and named as a file beside it
 *     meshes: [{ id, name, positions, indices, normals?, uvs?, colors?, triMaterial? }],
 *     nodes: [{ name, parent: index of an EARLIER-OR-LATER node | -1, matrix?: 16 numbers column-major (translation at 12..14),
 *               mesh?: a mesh id, materials?: [material ids] }],
 *   }
 *   Coordinates, matrices' translations and every length are in METRES in the scene, whatever `unit` is. positions: 3 numbers per
 *   vertex; indices: 3 per triangle (a triangle's corners); normals / uvs: one per vertex (3 / 2 numbers), a vertex that needs two
 *   normals or two uvs is two vertices; uvs have their origin bottom-left (v up, as OBJ and FBX). triMaterial: per triangle, an index
 *   into that node's `materials` (absent = the node's first material for all). colors: 4 per vertex, linear RGBA, written as they are
 *   (a vertex that needs two colors is two vertices).
 *   uvs2: a second UV set (for baked light), as uvs: 2 per vertex; written only when the mesh has uvs too.
 *   opts = { outUp: 'Y' | 'Z' (the axis the FILE points up; default 'Y'), date: Date (the timestamp; default now), creator: string }
 *
 * Rules (each one is tested in tools/fbx/test.mjs):
 * - Axes: the file says what it is. outUp 'Y' writes UpAxis 1 / FrontAxis 2 / CoordAxis 0 (the default of the format), outUp 'Z' writes
 *   UpAxis 2 / FrontAxis 1 with sign −1 / CoordAxis 0. When `up` differs from `outUp` every position, normal and node matrix is turned
 *   with the same similarity A (Z up → Y up: (x, y, z) → (x, z, −y)); matrices become A·M·A⁻¹. Right-handed either way.
 * - Units: coordinates are written in the document's unit (metres × 100 / unit.cm) and GlobalSettings UnitScaleFactor = unit.cm
 *   (= centimetres in one file unit; 1 = centimetres, 100 = metres, 0.1 = millimetres, 2.54 = inches), OriginalUnitScaleFactor the same. A
 *   program that converts to its own unit gets the real size back. 64-bit doubles everywhere: Vertices, Normals, UV, Lcl values.
 * - Names: an object's name is written the way binary files write it, "name\0\x01Class".
 * - Nodes: Model (Mesh when it has a mesh, else Null) with Lcl Translation / Rotation (degrees, order XYZ) / Scaling taken from the
 *   node's matrix (rotation · scaling; negative scale for a mirror). A matrix that is not translation·rotation·scale (a shear) is baked
 *   into the vertices of a leaf node, and counted in report.sheared for any other.
 * - One Geometry per mesh id, connected to every node that uses it (components stay shared). Normals by polygon vertex; UVs by polygon
 *   vertex, indexed to the vertex's uv; vertex colors (when the mesh has them) the same way; the materials by polygon. Faces are triangles.
 * - Materials: Phong shading model; the base colour is DiffuseColor (FBX has no other base colour property), written scene-linear: the
 *   scene's colour is as shown (sRGB, 0..1) and is converted with the sRGB transfer function, the convention ModelCraft's FBX reader
 *   states (pbr.js: "colours in FBX files are linear in practice"). Whether other programs take it as linear is a hand check
 *   (docs/community-tests/ORS5.2-HAND.md). Opacity when below 1.
 *   Textures: only what a material lists in `textures`: one Texture + Video per picture and UV set, the picture embedded, connected
 *   to the material property `slot` (MW.633). Arrays are written uncompressed (encoding 0).
 */

const VERSION = 7400;
const MAGIC = 'Kaydara FBX Binary  \0';
const enc = new TextEncoder();
const NUL13 = 13;   // the null record that ends a node's nested records (version 7400)

// ---------------------------------------------------------------------------------------------------------- bytes

class Sink {
  constructor(n = 1 << 16) { this.buf = new Uint8Array(n); this.dv = new DataView(this.buf.buffer); this.pos = 0; }
  need(n) {
    if (this.pos + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.pos + n) size *= 2;
    const b = new Uint8Array(size);
    b.set(this.buf.subarray(0, this.pos));
    this.buf = b; this.dv = new DataView(b.buffer);
  }
  u8(v) { this.need(1); this.buf[this.pos++] = v; }
  u32(v) { this.need(4); this.dv.setUint32(this.pos, v >>> 0, true); this.pos += 4; }
  i16(v) { this.need(2); this.dv.setInt16(this.pos, v, true); this.pos += 2; }
  i32(v) { this.need(4); this.dv.setInt32(this.pos, v, true); this.pos += 4; }
  f32(v) { this.need(4); this.dv.setFloat32(this.pos, v, true); this.pos += 4; }
  f64(v) { this.need(8); this.dv.setFloat64(this.pos, v, true); this.pos += 8; }
  i64(v) { this.need(8); this.dv.setBigInt64(this.pos, BigInt(v), true); this.pos += 8; }
  bytes(a) { this.need(a.length); this.buf.set(a, this.pos); this.pos += a.length; }
  zeros(n) { this.need(n); this.buf.fill(0, this.pos, this.pos + n); this.pos += n; }
  out() { return this.buf.slice(0, this.pos); }
}

/** A property: [type letter, value]. Scalars Y C I F D L, strings S, raw R, arrays i d l f b. */
const P = {
  I: (v) => ['I', v], D: (v) => ['D', v], L: (v) => ['L', v], S: (v) => ['S', v], C: (v) => ['C', v ? 1 : 0], R: (v) => ['R', v],
  i: (v) => ['i', v], d: (v) => ['d', v], l: (v) => ['l', v],
};

function writeProp(s, [type, v]) {
  s.u8(type.charCodeAt(0));
  switch (type) {
    case 'C': s.u8(v ? 1 : 0); break;
    case 'Y': s.i16(v); break;
    case 'I': s.i32(v); break;
    case 'F': s.f32(v); break;
    case 'D': s.f64(v); break;
    case 'L': s.i64(v); break;
    case 'S': { const b = enc.encode(v); s.u32(b.length); s.bytes(b); break; }
    case 'R': s.u32(v.length); s.bytes(v); break;
    case 'i': case 'd': case 'l': {
      const w = type === 'i' ? 4 : 8;
      s.u32(v.length); s.u32(0); s.u32(v.length * w);   // count, encoding 0 (raw), byte length
      s.need(v.length * w);
      for (let k = 0; k < v.length; k++) {
        if (type === 'i') s.dv.setInt32(s.pos + k * 4, v[k], true);
        else if (type === 'd') s.dv.setFloat64(s.pos + k * 8, v[k], true);
        else s.dv.setBigInt64(s.pos + k * 8, BigInt(v[k]), true);
      }
      s.pos += v.length * w;
      break;
    }
    default: throw new Error('fbx-write: property type ' + type);
  }
}

/** One node record (version 7400: three u32 fields). `kids` writes the nested records; a node with any gets the 13-byte null record. */
function node(s, name, props = [], kids = null) {
  const start = s.pos;
  s.u32(0); s.u32(props.length); s.u32(0);   // end offset and property list length are patched below
  const nb = enc.encode(name);
  s.u8(nb.length); s.bytes(nb);
  const p0 = s.pos;
  for (const p of props) writeProp(s, p);
  const plen = s.pos - p0;
  if (kids) {
    const before = s.pos;
    kids();
    if (s.pos > before) s.zeros(NUL13);
  }
  s.dv.setUint32(start, s.pos, true);
  s.dv.setUint32(start + 8, plen, true);
}

// ---------------------------------------------------------------------------------------------------------- maths

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mmul = (a, b) => {   // column-major a·b
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
const isIdentity = (m) => m.every((v, i) => Math.abs(v - IDENT[i]) < 1e-15);
/** Axis change source up → file up, a rotation (det +1): A as a 3x3 row-major list of rows. */
const axisRows = (up, outUp) => (up === outUp ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : up === 'Z' ? [[1, 0, 0], [0, 0, 1], [0, -1, 0]] : [[1, 0, 0], [0, 0, -1], [0, 1, 0]]);
const mat4 = (A) => [A[0][0], A[1][0], A[2][0], 0, A[0][1], A[1][1], A[2][1], 0, A[0][2], A[1][2], A[2][2], 0, 0, 0, 0, 1];
const inv4Rot = (A) => [A[0][0], A[0][1], A[0][2], 0, A[1][0], A[1][1], A[1][2], 0, A[2][0], A[2][1], A[2][2], 0, 0, 0, 0, 1];   // transpose = inverse of a rotation

/** matrix → { t, r (degrees, XYZ), s, exact } with M = T · R(z)·R(y)·R(x) · S (column-major). */
export function decompose(m) {
  const t = [m[12], m[13], m[14]];
  const c = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]];
  const L = c.map((v) => Math.hypot(v[0], v[1], v[2]));
  const det = c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0]);
  const s = L.slice();
  if (det < 0) s[0] = -s[0];
  const col = c.map((v, i) => (L[i] > 0 ? v.map((x) => x / s[i]) : [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0]));
  // rows of R: r[i][j] = col[j][i]
  const r = (i, j) => col[j][i];
  const sy = -r(2, 0);
  const b = Math.asin(Math.max(-1, Math.min(1, sy)));
  let a, g;
  if (Math.abs(sy) < 1 - 1e-12) { a = Math.atan2(r(2, 1), r(2, 2)); g = Math.atan2(r(1, 0), r(0, 0)); } else { a = Math.atan2(-r(1, 2), r(1, 1)); g = 0; }
  const R2D = 180 / Math.PI;
  const out = { t, r: [a * R2D, b * R2D, g * R2D], s };
  const back = compose(out);
  const tol = 1e-9 * (1 + Math.max(...m.map(Math.abs)));
  out.exact = back.every((v, i) => Math.abs(v - m[i]) <= tol) && Math.abs(m[3]) + Math.abs(m[7]) + Math.abs(m[11]) + Math.abs(m[15] - 1) < 1e-12;
  return out;
}
/** The matrix of { t, r, s } the way a reader composes it (rotation order XYZ: X first). */
export function compose({ t, r, s }) {
  const D = Math.PI / 180, [ca, sa, cb, sb, cg, sg] = [Math.cos(r[0] * D), Math.sin(r[0] * D), Math.cos(r[1] * D), Math.sin(r[1] * D), Math.cos(r[2] * D), Math.sin(r[2] * D)];
  // R = Rz(g) Ry(b) Rx(a), row-major rows
  const R = [[cg * cb, cg * sb * sa - sg * ca, cg * sb * ca + sg * sa], [sg * cb, sg * sb * sa + cg * ca, sg * sb * ca - cg * sa], [-sb, cb * sa, cb * ca]];
  return [R[0][0] * s[0], R[1][0] * s[0], R[2][0] * s[0], 0, R[0][1] * s[1], R[1][1] * s[1], R[2][1] * s[1], 0, R[0][2] * s[2], R[1][2] * s[2], R[2][2] * s[2], 0, t[0], t[1], t[2], 1];
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const clean = (s, d) => String(s ?? d ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200) || d || 'Object';
const cls = (name, kind) => clean(name, kind) + '\u0000\u0001' + kind;

// ---------------------------------------------------------------------------------------------------------- the file

export function writeFbx(scene, opts = {}) {
  const outUp = opts.outUp === 'Z' ? 'Z' : 'Y';
  const up = scene.up === 'Z' ? 'Z' : 'Y';
  const unit = scene.unit && Number.isFinite(scene.unit.cm) && scene.unit.cm > 0 ? scene.unit : { name: 'm', cm: 100 };
  const k = 100 / unit.cm;   // metres → file units
  const A = axisRows(up, outUp), At = inv4Rot(A), A4 = mat4(A);
  const date = opts.date || new Date();
  const creator = clean(opts.creator, 'cc-fbx');
  const report = { meshes: 0, triangles: 0, vertices: 0, nodes: 0, materials: 0, sheared: 0, baked: 0, mirrored: 0, units: unit.name, unitScaleFactor: unit.cm, up: outUp, sourceUp: up, version: VERSION };

  const nodes = scene.nodes || [];
  const meshById = new Map((scene.meshes || []).map((m) => [m.id, m]));
  const matById = new Map((scene.materials || []).map((m) => [m.id, m]));

  // ids: sequential, well away from 0 (the root)
  let nextId = 1000000;
  const id = () => nextId++;
  const nodeId = nodes.map(() => id());
  const usedMesh = new Map();   // mesh id → { gid, baked: false }
  const matIdOf = new Map();
  const geometries = [];        // { gid, mesh, positions (converted), normals }

  const rot = (v, i, out, o) => { out[o] = A[0][0] * v[i] + A[0][1] * v[i + 1] + A[0][2] * v[i + 2]; out[o + 1] = A[1][0] * v[i] + A[1][1] * v[i + 1] + A[1][2] * v[i + 2]; out[o + 2] = A[2][0] * v[i] + A[2][1] * v[i + 1] + A[2][2] * v[i + 2]; };
  const convertMesh = (mesh, bake = null) => {
    const n = mesh.positions.length / 3;
    const pos = new Array(n * 3);
    const tmp = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      let x = mesh.positions[v * 3], y = mesh.positions[v * 3 + 1], z = mesh.positions[v * 3 + 2];
      if (bake) { const X = bake[0] * x + bake[4] * y + bake[8] * z + bake[12], Y = bake[1] * x + bake[5] * y + bake[9] * z + bake[13], Z = bake[2] * x + bake[6] * y + bake[10] * z + bake[14]; x = X; y = Y; z = Z; }
      tmp[0] = x; tmp[1] = y; tmp[2] = z;
      rot(tmp, 0, pos, v * 3);
      pos[v * 3] *= k; pos[v * 3 + 1] *= k; pos[v * 3 + 2] *= k;
    }
    let nor = null;
    if (mesh.normals && mesh.normals.length === mesh.positions.length) {
      nor = new Array(n * 3);
      for (let v = 0; v < n; v++) {
        let x = mesh.normals[v * 3], y = mesh.normals[v * 3 + 1], z = mesh.normals[v * 3 + 2];
        if (bake) { const X = bake[0] * x + bake[4] * y + bake[8] * z, Y = bake[1] * x + bake[5] * y + bake[9] * z, Z = bake[2] * x + bake[6] * y + bake[10] * z; const l = Math.hypot(X, Y, Z) || 1; x = X / l; y = Y / l; z = Z / l; }
        tmp[0] = x; tmp[1] = y; tmp[2] = z;
        rot(tmp, 0, nor, v * 3);
      }
    }
    return { pos, nor };
  };

  // local matrices, in the file's axes and unit
  const children = nodes.map(() => []);
  nodes.forEach((nd, i) => { if (Number.isInteger(nd.parent) && nd.parent >= 0 && nd.parent < nodes.length && nd.parent !== i) children[nd.parent].push(i); });
  const locals = nodes.map((nd, i) => {
    const m0 = Array.isArray(nd.matrix) && nd.matrix.length === 16 && nd.matrix.every(Number.isFinite) ? nd.matrix : IDENT;
    let m = mmul(A4, mmul(m0, At));
    m[12] *= k; m[13] *= k; m[14] *= k;
    let d = decompose(m);
    let bake = null;
    if (!d.exact) {
      if (!children[i].length && nd.mesh !== undefined && meshById.has(nd.mesh)) { bake = m0; m = IDENT; d = decompose(m); report.baked++; }
      else report.sheared++;
    }
    if (d.s[0] * d.s[1] * d.s[2] < 0) report.mirrored++;
    return { d, bake };
  });

  // geometry
  const geomOf = nodes.map((nd, i) => {
    if (nd.mesh === undefined || !meshById.has(nd.mesh)) return null;
    const mesh = meshById.get(nd.mesh);
    if (locals[i].bake) {
      // sheared leaf: its own copy with the matrix baked in (axis change then applied by convertMesh)
      const g = { gid: id(), mesh, ...convertMesh(mesh, locals[i].bake) };
      geometries.push(g);
      return g;
    }
    if (!usedMesh.has(nd.mesh)) { const g = { gid: id(), mesh, ...convertMesh(mesh) }; usedMesh.set(nd.mesh, g); geometries.push(g); }
    return usedMesh.get(nd.mesh);
  });

  // materials actually used
  const usedMats = [];
  for (const nd of nodes) for (const mid of nd.materials || []) if (matById.has(mid) && !matIdOf.has(mid)) { matIdOf.set(mid, id()); usedMats.push(matById.get(mid)); }

  // pictures: one Texture + Video per (image, UV set) a used material lists
  const imageById = new Map((scene.images || []).map((im) => [im.id, im]));
  const texOf = new Map();   // image | uvSet → { tid, vid, image, uvSet }
  const texKey = (t) => t.image + '|' + (t.uvSet || '');
  for (const m of usedMats) for (const t of m.textures || []) if (imageById.has(t.image) && !texOf.has(texKey(t))) texOf.set(texKey(t), { tid: id(), vid: id(), image: imageById.get(t.image), uvSet: t.uvSet || '' });

  const s = new Sink();
  s.bytes(enc.encode(MAGIC)); s.u8(0x1a); s.u8(0x00); s.u32(VERSION);

  const Y = date.getUTCFullYear(), Mo = date.getUTCMonth() + 1, D = date.getUTCDate(), H = date.getUTCHours(), Mi = date.getUTCMinutes(), Se = date.getUTCSeconds(), Ms = date.getUTCMilliseconds();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${p2(D)}/${p2(Mo)}/${Y} ${p2(H)}:${p2(Mi)}:${p2(Se)}.${String(Ms).padStart(3, '0')}`;

  const upIdx = outUp === 'Y' ? 1 : 2, frontIdx = outUp === 'Y' ? 2 : 1, frontSign = outUp === 'Y' ? 1 : -1;

  node(s, 'FBXHeaderExtension', [], () => {
    node(s, 'FBXHeaderVersion', [P.I(1003)]);
    node(s, 'FBXVersion', [P.I(VERSION)]);
    node(s, 'CreationTimeStamp', [], () => {
      node(s, 'Version', [P.I(1000)]); node(s, 'Year', [P.I(Y)]); node(s, 'Month', [P.I(Mo)]); node(s, 'Day', [P.I(D)]);
      node(s, 'Hour', [P.I(H)]); node(s, 'Minute', [P.I(Mi)]); node(s, 'Second', [P.I(Se)]); node(s, 'Millisecond', [P.I(Ms)]);
    });
    node(s, 'Creator', [P.S(creator)]);
  });
  node(s, 'FileId', [P.R(Uint8Array.from([0x28, 0xb3, 0x2a, 0xeb, 0xb6, 0x24, 0xcc, 0xc2, 0xbf, 0xc8, 0xb0, 0x2a, 0xa9, 0x2b, 0xfc, 0xf1]))]);
  node(s, 'CreationTime', [P.S(stamp)]);
  node(s, 'Creator', [P.S(creator)]);
  node(s, 'GlobalSettings', [], () => {
    node(s, 'Version', [P.I(1000)]);
    node(s, 'Properties70', [], () => {
      const pi = (n, v) => node(s, 'P', [P.S(n), P.S('int'), P.S('Integer'), P.S(''), P.I(v)]);
      const pd = (n, v) => node(s, 'P', [P.S(n), P.S('double'), P.S('Number'), P.S(''), P.D(v)]);
      pi('UpAxis', upIdx); pi('UpAxisSign', 1); pi('FrontAxis', frontIdx); pi('FrontAxisSign', frontSign); pi('CoordAxis', 0); pi('CoordAxisSign', 1);
      pi('OriginalUpAxis', -1); pi('OriginalUpAxisSign', 1);
      pd('UnitScaleFactor', unit.cm); pd('OriginalUnitScaleFactor', unit.cm);
    });
  });
  node(s, 'Documents', [], () => {
    node(s, 'Count', [P.I(1)]);
    node(s, 'Document', [P.L(id()), P.S(''), P.S('Scene')], () => {
      node(s, 'Properties70', [], () => {
        node(s, 'P', [P.S('SourceObject'), P.S('object'), P.S(''), P.S('')]);
        node(s, 'P', [P.S('ActiveAnimStackName'), P.S('KString'), P.S(''), P.S(''), P.S('')]);
      });
      node(s, 'RootNode', [P.L(0)]);
    });
  });
  node(s, 'References', []);
  node(s, 'Definitions', [], () => {
    node(s, 'Version', [P.I(100)]);
    node(s, 'Count', [P.I(1 + nodes.length + geometries.length + usedMats.length + 2 * texOf.size)]);
    if (texOf.size) for (const kind of ['Texture', 'Video']) node(s, 'ObjectType', [P.S(kind)], () => node(s, 'Count', [P.I(texOf.size)]));
    node(s, 'ObjectType', [P.S('GlobalSettings')], () => node(s, 'Count', [P.I(1)]));
    if (nodes.length) node(s, 'ObjectType', [P.S('Model')], () => {
      node(s, 'Count', [P.I(nodes.length)]);
      node(s, 'PropertyTemplate', [P.S('FbxNode')], () => node(s, 'Properties70', [], () => {
        const v3 = (n, v) => node(s, 'P', [P.S(n), P.S(n), P.S(''), P.S('A'), P.D(v[0]), P.D(v[1]), P.D(v[2])]);
        v3('Lcl Translation', [0, 0, 0]); v3('Lcl Rotation', [0, 0, 0]); v3('Lcl Scaling', [1, 1, 1]);
        node(s, 'P', [P.S('RotationOrder'), P.S('enum'), P.S(''), P.S(''), P.I(0)]);
        node(s, 'P', [P.S('Visibility'), P.S('Visibility'), P.S(''), P.S('A'), P.D(1)]);
      }));
    });
    if (geometries.length) node(s, 'ObjectType', [P.S('Geometry')], () => node(s, 'Count', [P.I(geometries.length)]));
    if (usedMats.length) node(s, 'ObjectType', [P.S('Material')], () => {
      node(s, 'Count', [P.I(usedMats.length)]);
      node(s, 'PropertyTemplate', [P.S('FbxSurfacePhong')], () => node(s, 'Properties70', [], () => {
        node(s, 'P', [P.S('ShadingModel'), P.S('KString'), P.S(''), P.S(''), P.S('Phong')]);
        node(s, 'P', [P.S('DiffuseColor'), P.S('Color'), P.S(''), P.S('A'), P.D(0.8), P.D(0.8), P.D(0.8)]);
      }));
    });
  });

  node(s, 'Objects', [], () => {
    for (const g of geometries) {
      const mesh = g.mesh;
      const tris = mesh.indices.length / 3 | 0;
      const nv = g.pos.length / 3;
      const poly = new Array(tris * 3);
      for (let t = 0; t < tris; t++) {
        poly[t * 3] = mesh.indices[t * 3]; poly[t * 3 + 1] = mesh.indices[t * 3 + 1];
        poly[t * 3 + 2] = ~mesh.indices[t * 3 + 2];   // the last corner of a polygon is stored as −index − 1
      }
      for (const v of mesh.indices) if (!(v >= 0 && v < nv)) throw new Error('fbx-write: index ' + v + ' outside ' + nv + ' vertices in mesh ' + mesh.id);
      report.meshes++; report.triangles += tris; report.vertices += nv;
      node(s, 'Geometry', [P.L(g.gid), P.S(cls(mesh.name, 'Geometry')), P.S('Mesh')], () => {
        node(s, 'Properties70', []);
        node(s, 'GeometryVersion', [P.I(124)]);
        node(s, 'Vertices', [P.d(g.pos)]);
        node(s, 'PolygonVertexIndex', [P.i(poly)]);
        if (g.nor) {
          const nn = new Array(tris * 9);
          for (let c = 0; c < tris * 3; c++) { const v = mesh.indices[c]; nn[c * 3] = g.nor[v * 3]; nn[c * 3 + 1] = g.nor[v * 3 + 1]; nn[c * 3 + 2] = g.nor[v * 3 + 2]; }
          node(s, 'LayerElementNormal', [P.I(0)], () => {
            node(s, 'Version', [P.I(101)]); node(s, 'Name', [P.S('')]);
            node(s, 'MappingInformationType', [P.S('ByPolygonVertex')]); node(s, 'ReferenceInformationType', [P.S('Direct')]);
            node(s, 'Normals', [P.d(nn)]);
          });
        }
        const hasUv = mesh.uvs && mesh.uvs.length === nv * 2;
        if (hasUv) {
          node(s, 'LayerElementUV', [P.I(0)], () => {
            node(s, 'Version', [P.I(101)]); node(s, 'Name', [P.S('UVMap')]);
            node(s, 'MappingInformationType', [P.S('ByPolygonVertex')]); node(s, 'ReferenceInformationType', [P.S('IndexToDirect')]);
            node(s, 'UV', [P.d(Array.from(mesh.uvs))]);
            node(s, 'UVIndex', [P.i(Array.from(mesh.indices))]);
          });
        }
        const hasUv2 = hasUv && mesh.uvs2 && mesh.uvs2.length === nv * 2;
        if (hasUv2) {
          node(s, 'LayerElementUV', [P.I(1)], () => {
            node(s, 'Version', [P.I(101)]); node(s, 'Name', [P.S('LightMapUV')]);
            node(s, 'MappingInformationType', [P.S('ByPolygonVertex')]); node(s, 'ReferenceInformationType', [P.S('IndexToDirect')]);
            node(s, 'UV', [P.d(Array.from(mesh.uvs2))]);
            node(s, 'UVIndex', [P.i(Array.from(mesh.indices))]);
          });
        }
        const hasColor = mesh.colors && mesh.colors.length === nv * 4;
        if (hasColor) {
          node(s, 'LayerElementColor', [P.I(0)], () => {
            node(s, 'Version', [P.I(101)]); node(s, 'Name', [P.S('Col')]);
            node(s, 'MappingInformationType', [P.S('ByPolygonVertex')]); node(s, 'ReferenceInformationType', [P.S('IndexToDirect')]);
            node(s, 'Colors', [P.d(Array.from(mesh.colors))]);
            node(s, 'ColorIndex', [P.i(Array.from(mesh.indices))]);
          });
        }
        const perTri = mesh.triMaterial && mesh.triMaterial.length === tris;
        const anyMat = geomUsersMaterials(g);
        if (anyMat) {
          node(s, 'LayerElementMaterial', [P.I(0)], () => {
            node(s, 'Version', [P.I(101)]); node(s, 'Name', [P.S('')]);
            node(s, 'MappingInformationType', [P.S(perTri ? 'ByPolygon' : 'AllSame')]); node(s, 'ReferenceInformationType', [P.S('IndexToDirect')]);
            node(s, 'Materials', [P.i(perTri ? Array.from(mesh.triMaterial) : [0])]);
          });
        }
        node(s, 'Layer', [P.I(0)], () => {
          node(s, 'Version', [P.I(100)]);
          const el = (type) => node(s, 'LayerElement', [], () => { node(s, 'Type', [P.S(type)]); node(s, 'TypedIndex', [P.I(0)]); });
          if (g.nor) el('LayerElementNormal');
          if (hasColor) el('LayerElementColor');
          if (hasUv) el('LayerElementUV');
          if (anyMat) el('LayerElementMaterial');
        });
        if (hasUv2) {
          node(s, 'Layer', [P.I(1)], () => {
            node(s, 'Version', [P.I(100)]);
            node(s, 'LayerElement', [], () => { node(s, 'Type', [P.S('LayerElementUV')]); node(s, 'TypedIndex', [P.I(1)]); });
          });
        }
      });
    }
    nodes.forEach((nd, i) => {
      const { d } = locals[i];
      const kind = geomOf[i] ? 'Mesh' : 'Null';
      node(s, 'Model', [P.L(nodeId[i]), P.S(cls(nd.name, 'Model')), P.S(kind)], () => {
        node(s, 'Version', [P.I(232)]);
        node(s, 'Properties70', [], () => {
          const v3 = (n, v) => node(s, 'P', [P.S(n), P.S(n), P.S(''), P.S('A'), P.D(v[0]), P.D(v[1]), P.D(v[2])]);
          if (d.t.some((x) => x !== 0)) v3('Lcl Translation', d.t);
          if (d.r.some((x) => x !== 0)) v3('Lcl Rotation', d.r);
          if (d.s.some((x) => x !== 1)) v3('Lcl Scaling', d.s);
        });
        node(s, 'Shading', [P.C(true)]);
        node(s, 'Culling', [P.S('CullingOff')]);
      });
      report.nodes++;
    });
    for (const m of usedMats) {
      const c = Array.isArray(m.color) && m.color.length >= 3 ? m.color.slice(0, 3).map((x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0.8)) : [0.8, 0.8, 0.8];
      const op = Number.isFinite(m.opacity) ? Math.min(1, Math.max(0, m.opacity)) : 1;
      const lin = c.map(toLinear);   // DiffuseColor is written scene-linear (see the header), as ModelCraft's reader (pbr.js fbxToOpenPBR) reads it
      node(s, 'Material', [P.L(matIdOf.get(m.id)), P.S(cls(m.name, 'Material')), P.S('')], () => {
        node(s, 'Version', [P.I(102)]);
        node(s, 'ShadingModel', [P.S('phong')]);
        node(s, 'MultiLayer', [P.I(0)]);
        node(s, 'Properties70', [], () => {
          node(s, 'P', [P.S('DiffuseColor'), P.S('Color'), P.S(''), P.S('A'), P.D(lin[0]), P.D(lin[1]), P.D(lin[2])]);
          node(s, 'P', [P.S('AmbientColor'), P.S('Color'), P.S(''), P.S('A'), P.D(0), P.D(0), P.D(0)]);
          node(s, 'P', [P.S('SpecularColor'), P.S('Color'), P.S(''), P.S('A'), P.D(0.1), P.D(0.1), P.D(0.1)]);
          node(s, 'P', [P.S('Shininess'), P.S('Number'), P.S(''), P.S('A'), P.D(20)]);
          if (op < 1) node(s, 'P', [P.S('Opacity'), P.S('double'), P.S('Number'), P.S(''), P.D(op)]);
        });
      });
      report.materials++;
    }
    for (const t of texOf.values()) {
      const file = clean(t.image.name, 'picture.png');
      node(s, 'Video', [P.L(t.vid), P.S(cls(file, 'Video')), P.S('Clip')], () => {
        node(s, 'Type', [P.S('Clip')]);
        node(s, 'Properties70', [], () => node(s, 'P', [P.S('Path'), P.S('KString'), P.S('XRefUrl'), P.S(''), P.S(file)]));
        node(s, 'UseMipMap', [P.I(0)]);
        node(s, 'Filename', [P.S(file)]);
        node(s, 'RelativeFilename', [P.S(file)]);
        node(s, 'Content', [P.R(t.image.bytes)]);
      });
      node(s, 'Texture', [P.L(t.tid), P.S(cls(file, 'Texture')), P.S('')], () => {
        node(s, 'Type', [P.S('TextureVideoClip')]);
        node(s, 'Version', [P.I(202)]);
        node(s, 'TextureName', [P.S(cls(file, 'Texture'))]);
        node(s, 'Properties70', [], () => { if (t.uvSet) node(s, 'P', [P.S('UVSet'), P.S('KString'), P.S(''), P.S(''), P.S(t.uvSet)]); });
        node(s, 'Media', [P.S(cls(file, 'Video'))]);
        node(s, 'FileName', [P.S(file)]);
        node(s, 'RelativeFilename', [P.S(file)]);
      });
      report.textures = (report.textures || 0) + 1;
    }
  });
  // which geometries carry material layers: any node using them lists a material
  function geomUsersMaterials(g) {
    return nodes.some((nd, i) => geomOf[i] === g && (nd.materials || []).some((mid) => matIdOf.has(mid)));
  }

  node(s, 'Connections', [], () => {
    nodes.forEach((nd, i) => {
      const parent = Number.isInteger(nd.parent) && nd.parent >= 0 && nd.parent < nodes.length && nd.parent !== i ? nodeId[nd.parent] : 0;
      node(s, 'C', [P.S('OO'), P.L(nodeId[i]), P.L(parent)]);
      if (geomOf[i]) node(s, 'C', [P.S('OO'), P.L(geomOf[i].gid), P.L(nodeId[i])]);
      for (const mid of nd.materials || []) if (matIdOf.has(mid)) node(s, 'C', [P.S('OO'), P.L(matIdOf.get(mid)), P.L(nodeId[i])]);
    });
    for (const t of texOf.values()) node(s, 'C', [P.S('OO'), P.L(t.vid), P.L(t.tid)]);
    for (const m of usedMats) for (const t of m.textures || []) if (texOf.has(texKey(t))) node(s, 'C', [P.S('OP'), P.L(texOf.get(texKey(t)).tid), P.L(matIdOf.get(m.id)), P.S(t.slot)]);
  });
  node(s, 'Takes', [], () => node(s, 'Current', [P.S('')]));

  s.zeros(NUL13);   // the null record that ends the top level
  // footer: an opaque 16-byte id, four zero bytes, zeros up to a multiple of 16, the version, 120 zero bytes, then the fixed 16-byte tail
  s.bytes(Uint8Array.from([0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e]));
  s.zeros(4);
  const pad = (16 - (s.pos % 16)) % 16 || 16;
  s.zeros(pad);
  s.u32(VERSION);
  s.zeros(120);
  s.bytes(Uint8Array.from([0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b]));
  return { bytes: s.out(), report };
}

/** Centimetres in one of ModelCraft's / the apps' unit keys (used by the adapters). */
export const UNIT_CM = { um: 0.0001, mm: 0.1, cm: 1, m: 100, km: 100000, in: 2.54, 'ft-in': 2.54, ft: 30.48, yd: 91.44, mi: 160934.4, mil: 0.00254 };
export const unitOf = (key) => (UNIT_CM[key] ? { name: key === 'ft-in' ? 'in' : key, cm: UNIT_CM[key] } : { name: 'm', cm: 100 });
