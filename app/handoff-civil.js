/* SPDX-License-Identifier: Apache-2.0 */
/**
 * handoff-civil.js — CivilCraft's side of the render hand-off (render/handoff.js has the package and the manifest). DOM-free.
 *
 *   civilHandoff({ build, name, appVersion }) → async (settings, { w, h, frames?, glb? }) → package { manifest, files }
 *     build({ budget }) = the Render dialog's own scene (render-site.js): the picture's geometry, materials and camera
 *     glb: true adds scene.glb, for engines that read glTF, not USD
 *
 * The stage is already Z up in metres, so it goes over unturned. A shape placed many times (the plants) is written once and
 * instanced. Engines that open the instances again (Blender) or count every copy (the glTF readers: 4 million triangles) get a
 * budget for the plants: detailed near the eye, light stand-ins beyond.
 */
import { cleanSettings } from './render/looks.js';
import { buildManifest, buildPackage } from './render/handoff.js';
import { OPENPBR_DEFAULTS } from './render/pt-pack.js';
import { UsdBuilder, identifier } from './usd/index.js';

export const USD_BUDGET = 10e6;
export const GLB_TRIANGLES = 3.9e6;

const matName = (key) => 'mat_' + identifier(String(key).replace(/^mat:/, ''));
const primOf = (key) => '/World/Looks/' + matName(key);
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** A geometry's triangles as loose corners (object space). */
function loose(g) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index?.array || null;
  if (!I) return { points: Float32Array.from(P), normals: Float32Array.from(N) };
  const points = new Float32Array(I.length * 3), normals = new Float32Array(I.length * 3);
  for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) { points[i * 3 + a] = P[I[i] * 3 + a]; normals[i * 3 + a] = N[I[i] * 3 + a]; }
  return { points, normals };
}

/** The shapes (geometry + material, written once) and where each stands. */
export function shapesOf(items) {
  const shapes = new Map(), placed = [];
  const ids = new Map();
  for (const it of items) {
    let g = ids.get(it.geometry);
    if (g === undefined) ids.set(it.geometry, (g = ids.size));
    const key = g + '|' + it.look;
    let s = shapes.get(key);
    if (!s) shapes.set(key, (s = { key, geometry: it.geometry, look: it.look, count: 0 }));
    s.count++;
    placed.push({ shape: s, matrix: it.matrix || null });
  }
  return { shapes: [...shapes.values()], placed };
}

function usdOf({ shapes, placed }, manifest, { name, appVersion }) {
  const b = new UsdBuilder({ app: 'CivilCraft', appVersion, source: name, doc: name });
  const looks = new Map(manifest.materials.filter((m) => m.key !== '__ground').map((m) => [m.key, b.material(matName(m.key), m.openpbr)]));
  const mesh = (parent, n, s) => {
    const { points, normals } = loose(s.geometry), count = points.length / 3;
    return b.mesh(parent, n, { points, counts: new Int32Array(count / 3).fill(3), indices: Int32Array.from({ length: count }, (_, i) => i), normals: { values: normals, interp: 'vertex' }, doubleSided: true }, { material: looks.get(s.look) });
  };
  const protos = shapes.some((s) => s.count > 1 || placed.some((p) => p.shape === s && p.matrix)) ? b.prim(b.root, 'Prototypes', 'Scope', { specifier: 'class' }) : null;
  const protoOf = new Map();
  let site = null;
  shapes.forEach((s, i) => {
    if (s.count === 1 && !placed.find((p) => p.shape === s).matrix) { mesh(b.root, 'Part_' + (i + 1), s); return; }
    const p = b.group(protos, 'Shape_' + (i + 1));
    mesh(p, 'Mesh', s);
    protoOf.set(s, p);
  });
  let n = 0;
  for (const p of placed) {
    const proto = protoOf.get(p.shape);
    if (!proto) continue;
    site ||= b.group(b.root, 'Placed', { type: 'Scope' });
    b.group(site, 'I_' + ++n, { matrix: p.matrix || IDENT, instanceable: true, references: [proto] });
  }
  return b.write('usdc');
}

/** Binary glTF (Y up): a mesh per shape (positions kept Z up), a node per placement that turns it upright in place. */
export function glbOf({ shapes, placed }, materials) {
  const json = { asset: { version: '2.0', generator: 'CadCraft CivilCraft' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] };
  const chunks = [];
  let bytes = 0;
  const accessor = (data, bounds) => {
    json.bufferViews.push({ buffer: 0, byteOffset: bytes, byteLength: data.byteLength, target: 34962 });
    chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    bytes += data.byteLength;
    const a = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: data.length / 3, type: 'VEC3' };
    if (bounds) {
      a.min = [Infinity, Infinity, Infinity]; a.max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < data.length; i++) { const k = i % 3; a.min[k] = Math.min(a.min[k], data[i]); a.max[k] = Math.max(a.max[k], data[i]); }
    }
    return json.accessors.push(a) - 1;
  };
  const index = new Map();
  for (const m of materials) {
    if (m.key === '__ground') continue;
    const p = { ...OPENPBR_DEFAULTS, ...m.openpbr }, alpha = p.transmission_weight > 0 ? Math.max(0.05, 1 - p.transmission_weight) : 1;
    index.set(m.key, json.materials.push({ name: 'Material ' + m.key.replace(/^mat:/, ''), doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...p.base_color, alpha], metallicFactor: p.base_metalness, roughnessFactor: p.specular_roughness }, ...(alpha < 1 ? { alphaMode: 'BLEND' } : {}) }) - 1);
  }
  const meshOf = new Map();
  for (const s of shapes) {
    const { points, normals } = loose(s.geometry);
    const primitive = { attributes: { POSITION: accessor(points, true), NORMAL: accessor(normals) }, mode: 4 };
    if (index.has(s.look)) primitive.material = index.get(s.look);
    meshOf.set(s, json.meshes.push({ primitives: [primitive] }) - 1);
  }
  for (const p of placed) {
    const m = p.matrix || IDENT, matrix = [];
    for (let c = 0; c < 4; c++) matrix.push(m[c * 4], m[c * 4 + 2], -m[c * 4 + 1] + 0, m[c * 4 + 3]);   // (x, y, z) → (x, z, −y)
    json.scenes[0].nodes.push(json.nodes.push({ mesh: meshOf.get(p.shape), matrix }) - 1);
  }
  json.buffers[0].byteLength = bytes;
  const text = new TextEncoder().encode(JSON.stringify(json)), jsonLen = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + jsonLen + 8 + bytes), v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true);
  v.setUint32(12, jsonLen, true); v.setUint32(16, 0x4e4f534a, true);
  out.fill(32, 20, 20 + jsonLen); out.set(text, 20);
  v.setUint32(20 + jsonLen, bytes, true); v.setUint32(24 + jsonLen, 0x004e4942, true);
  let o = 28 + jsonLen;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export function civilHandoff({ build, name = 'Site', appVersion = '' }) {
  return async (settingsIn, { w, h, frames = null, glb = false }) => {
    const settings = cleanSettings({ ...settingsIn, mode: 'hq' });
    // the glTF readers count every copy against their limit: what is not a plant is measured first, the rest is the plants' budget
    let budget = USD_BUDGET;
    if (glb) {
      const bare = build({ settings, budget: 0 });
      budget = Math.max(0, GLB_TRIANGLES - (bare.stats.triangles - bare.stats.plantTriangles));
      bare.dispose?.();
    }
    const scene = build({ settings, budget });
    try {
      const manifest = buildManifest({ app: 'CivilCraft', appVersion, scene, settings, w, h, usdFile: 'scene.usdc', primOf, frames, created: new Date().toISOString() });
      const shapes = shapesOf(scene.items);
      return buildPackage({ manifest, usd: usdOf(shapes, manifest, { name, appVersion }), ies: manifest.iesFiles, extra: glb ? { 'scene.glb': glbOf(shapes, manifest.materials) } : {} });
    } finally { scene.dispose?.(); }
  };
}
