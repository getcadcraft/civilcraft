/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sc-fixtures.mjs — hand-made .sc designs for the ORS4.46 tests: solids with known volumes, one for each surface and
 * curve kind the format has, written by this small encoder. No third-party design file is in the repository.
 *   SOLIDS: { name → () => { solid, volume, area } }
 *   encodeBody(solid, { color, paint }) → bytes ("SCBREP05")   encodeMeshSlice(positions, triangles, color)
 *   makeDesign({ bodies: [{ name, bytes, ... }], document, ... }) → .sc bytes    zipFile(entries)
 */
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const TAU = 2 * Math.PI, H = Math.PI / 2;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------- the tagged binary values

export function encodeValue(v) {
  const out = [];
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); out.push(b); };
  const str = (s) => { const b = Buffer.from(s); u32(b.length); out.push(b); };
  const w = (x) => {
    if (x === null || x === undefined) out.push(Buffer.from([0]));
    else if (typeof x === 'boolean') out.push(Buffer.from([x ? 2 : 1]));
    else if (typeof x === 'number') { const b = Buffer.alloc(9); if (Number.isInteger(x) && x >= 0 && !Object.is(x, -0)) { b[0] = 4; b.writeBigUInt64LE(BigInt(x), 1); } else { b[0] = 5; b.writeDoubleLE(x, 1); } out.push(b); }
    else if (typeof x === 'string') { out.push(Buffer.from([6])); str(x); }
    else if (Array.isArray(x)) { out.push(Buffer.from([7])); u32(x.length); x.forEach(w); }
    else { const keys = Object.keys(x).filter((k) => x[k] !== undefined).sort(); out.push(Buffer.from([8])); u32(keys.length); for (const k of keys) { str(k); w(x[k]); } }
  };
  w(v);
  return Buffer.concat(out);
}
export const encodeBody = (solid, { color = null, paint = null } = {}) => Buffer.concat([Buffer.from('SCBREP05'),
  encodeValue({ solid, metadata: { version: 1, color, paint, boundaries: null, face_sources: null, history: { operands: 0, faces: [], edges: [] }, preserve_boundaries: false }, runtime: { size: 10.5, coarse_missing: null } })]);

export function encodeMeshSlice(positions, triangles, color = null) {
  const head = Buffer.from(JSON.stringify({ positions: positions.length, triangles: triangles.length, color, paint: null }));
  const len = Buffer.alloc(4); len.writeUInt32LE(head.length);
  const p = Buffer.alloc(positions.length * 24); positions.flat().forEach((x, i) => p.writeDoubleLE(x, i * 8));
  const t = Buffer.alloc(triangles.length * 12); triangles.flat().forEach((x, i) => t.writeUInt32LE(x, i * 4));
  return Buffer.concat([Buffer.from('SCMESH01'), len, head, p, t]);
}

// ---------------------------------------------------------------- records

const line2 = (t0, t1, a, b) => ({ kind: 'spline', knots: [t0, t0, t1, t1], points: [a, b] });
const frame = (o = [0, 0, 0], x = [1, 0, 0], y = [0, 1, 0]) => ({ origin: o, x_axis: x, y_axis: y });
/** A full circle as the rational quadratic spline CAD kernels hold, knots by quarter turn. */
function circleNurbs(map) {
  const c = Math.SQRT1_2, ctl = [[1, 0, 1], [1, 1, c], [0, 1, 1], [-1, 1, c], [-1, 0, 1], [-1, -1, c], [0, -1, 1], [1, -1, c], [1, 0, 1]];
  return { knots: [0, 0, 0, H, H, Math.PI, Math.PI, 3 * H, 3 * H, TAU, TAU, TAU], homogeneous: ctl.map(([x, y, w]) => { const p = map(x, y); return [...p.map((q) => q * w), w]; }) };
}
const circle3 = (r, z) => ({ curve: { kind: 'circle', frame: frame([0, 0, z]), radius: r }, nurbs: { kind: 'rational_spline', ...circleNurbs((x, y) => [r * x, r * y, z]) } });
const circle2 = (a, b) => ({ kind: 'rational_spline', ...circleNurbs(a ? a : b) });

/** A record from plain parts: faces' loops name edges as [edge, forward, pcurve]; uses are filled in. */
function record(vertices, edges, faces) {
  const es = edges.map((e) => ({ curve: e.curve, ...(e.nurbs ? { nurbs: e.nurbs } : {}), interval: e.interval, vertices: e.vertices, tolerance: 1e-5, uses: [] }));
  const fs = faces.map((f, fi) => ({ surface: f.surface, ...(f.nurbs ? { nurbs: f.nurbs } : {}), domain: [[0, 1], [0, 1]], loops: f.loops.map((l, li) => ({ kind: 'edges', edges: l.map(([edge, forward, pcurve], position) => { es[edge].uses.push({ face: fi, loop: li, position, upper: !forward }); return { edge, forward, pcurve }; }) })) }));
  return {
    version: 4, tolerance: 1e-5, regions: [{ shells: [], void: false }, { shells: [0], void: false }],
    shells: [{ kind: 'faces', faces: fs.map((_, i) => ({ face: i, forward: true })), wires: [] }],
    faces: fs, edges: es, vertices: vertices.map((point) => ({ point, tolerance: 1e-5 })),
  };
}

/** A box; `as` picks how its faces and edges are written: plane | plane_through | spline, line | polyline. */
export function box(a = 30, b = 20, c = 10, { surface = 'plane', edge = 'line', origin = [0, 0, 0] } = {}) {
  const [x, y, z] = origin;
  const V = [[0, 0, 0], [a, 0, 0], [a, b, 0], [0, b, 0], [0, 0, c], [a, 0, c], [a, b, c], [0, b, c]].map((p) => [p[0] + x, p[1] + y, p[2] + z]);
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const edges = [], keys = new Map();
  const faces = quads.map((q) => {
    const o = V[q[0]], u = V[q[1]].map((v, i) => v - o[i]), v = V[q[3]].map((w, i) => w - o[i]);
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const loop = q.map((from, k) => {
      const to = q[(k + 1) % 4], key = [from, to].sort().join();
      let i = keys.get(key);
      if (i === undefined) {
        i = edges.length; keys.set(key, i);
        const mid = V[from].map((s, j) => (s + V[to][j]) / 2);
        edges.push({ curve: edge === 'polyline' ? { kind: 'polyline', points: [V[from], mid, V[to]] } : { kind: 'line', start: V[from], end: V[to] }, interval: [0, edge === 'polyline' ? 2 : 1], vertices: [from, to] });
      }
      const e = edges[i], fwd = e.vertices[0] === from, [t0, t1] = e.interval;
      return [i, fwd, line2(t0, t1, uv[fwd ? k : (k + 1) % 4], uv[fwd ? (k + 1) % 4 : k])];
    });
    const add = (p) => o.map((s, i) => s + p[i]);
    const s = surface === 'plane' ? { kind: 'plane', origin: o, u_axis: u, v_axis: v }
      : surface === 'plane_through' ? { kind: 'plane_through', origin: o, u_point: add(u), v_point: add(v) }
        : { kind: 'spline', u_knots: [0, 0, 1, 1], v_knots: [0, 0, 1, 1], points: [[o, add(v)], [add(u), add(u.map((w, i) => w + v[i]))]] };
    return { surface: s, loops: [loop] };
  });
  return { solid: record(V, edges, faces), volume: a * b * c, area: 2 * (a * b + b * c + a * c) };
}

/** A cylinder: the side as `cylinder` or `placed_revolution`; the rims as circles or traced intersection curves. */
export function cylinder(r = 10, h = 25, { side = 'cylinder', rim = 'circle' } = {}) {
  const V = [[r, 0, 0], [r, 0, h]];
  const cyl = side === 'placed_revolution'
    ? { kind: 'placed_revolution', profile: { kind: 'line', start: [r, 0, 0], end: [r, 0, h] }, origin: [0, 0, 0], axis: [0, 0, 1], matrix: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], forward: false }
    : { kind: 'cylinder', frame: frame(), radius: r };
  const top = side === 'placed_revolution' ? 1 : h;
  const rimEdge = (z, v) => {
    if (rim !== 'surface_intersection') return { ...circle3(r, z), interval: [0, TAU], vertices: [v, v] };
    const n = 48, pts = Array.from({ length: n + 1 }, (_, i) => [r * Math.cos(TAU * i / n), r * Math.sin(TAU * i / n), z]);
    pts[n] = pts[0];
    return { curve: { kind: 'surface_intersection', surfaces: [{ kind: 'cylinder', frame: frame(), radius: r }, { kind: 'plane', origin: [0, 0, z], u_axis: [1, 0, 0], v_axis: [0, 1, 0] }], leader: { kind: 'polyline', points: pts }, tolerance: 1e-6 }, interval: [0, n], vertices: [v, v] };
  };
  const edges = [rimEdge(0, 0), rimEdge(h, 1), { curve: { kind: 'line', start: V[0], end: V[1] }, interval: [0, 1], vertices: [0, 1] }];
  const [t0, t1] = edges[0].interval;
  const round = (flip) => {
    if (rim !== 'surface_intersection') return circle2((x, y) => [r * x, (flip ? -r : r) * y]);
    const n = 48;
    return { kind: 'spline', knots: [0, 0, ...Array.from({ length: n - 1 }, (_, i) => i + 1), n, n], points: Array.from({ length: n + 1 }, (_, i) => [r * Math.cos(TAU * i / n), (flip ? -r : r) * Math.sin(TAU * i / n)]) };
  };
  const faces = [
    { surface: cyl, loops: [[[0, true, line2(t0, t1, [0, 0], [TAU, 0])], [2, true, line2(0, 1, [TAU, 0], [TAU, top])], [1, false, line2(t0, t1, [0, top], [TAU, top])], [2, false, line2(0, 1, [0, 0], [0, top])]]] },
    // the bottom cap looks down: its v axis is -y
    { surface: { kind: 'plane', origin: [0, 0, 0], u_axis: [1, 0, 0], v_axis: [0, -1, 0] }, loops: [[[0, false, round(true)]]] },
    { surface: { kind: 'plane', origin: [0, 0, h], u_axis: [1, 0, 0], v_axis: [0, 1, 0] }, loops: [[[1, true, round(false)]]] },
  ];
  return { solid: record(V, edges, faces), volume: Math.PI * r * r * h, area: TAU * r * h + TAU * r * r };
}

export function sphere(r = 12) {
  const V = [[0, 0, -r], [0, 0, r]];
  const edges = [{ curve: { kind: 'circle', frame: frame([0, 0, 0], [1, 0, 0], [0, 0, 1]), radius: r }, interval: [-H, H], vertices: [0, 1] }];
  const faces = [{ surface: { kind: 'sphere', frame: frame(), radius: r }, loops: [[[0, true, line2(-H, H, [TAU, -H], [TAU, H])], [0, false, line2(-H, H, [0, -H], [0, H])]]] }];
  return { solid: record(V, edges, faces), volume: 4 / 3 * Math.PI * r ** 3, area: 4 * Math.PI * r * r };
}

export function torus(R = 30, r = 8) {
  const V = [[R + r, 0, 0]];
  const edges = [
    { curve: { kind: 'circle', frame: frame(), radius: R + r }, interval: [0, TAU], vertices: [0, 0] },
    { curve: { kind: 'circle', frame: frame([R, 0, 0], [1, 0, 0], [0, 0, 1]), radius: r }, interval: [0, TAU], vertices: [0, 0] },
  ];
  const faces = [{ surface: { kind: 'torus', frame: frame(), major_radius: R, minor_radius: r }, loops: [[[0, true, line2(0, TAU, [0, 0], [TAU, 0])], [1, true, line2(0, TAU, [TAU, 0], [TAU, TAU])], [0, false, line2(0, TAU, [0, TAU], [TAU, TAU])], [1, false, line2(0, TAU, [0, 0], [0, TAU])]]] }];
  return { solid: record(V, edges, faces), volume: 2 * Math.PI ** 2 * R * r * r, area: 4 * Math.PI ** 2 * R * r };
}

export function cone(r = 10, h = 24) {
  const V = [[r, 0, 0], [0, 0, h]];
  const edges = [{ ...circle3(r, 0), interval: [0, TAU], vertices: [0, 0] }, { curve: { kind: 'line', start: V[0], end: V[1] }, interval: [0, 1], vertices: [0, 1] }];
  const faces = [
    { surface: { kind: 'cone', frame: frame(), radius_at_origin: r, half_angle: -Math.atan(r / h) }, loops: [[[0, true, line2(0, TAU, [0, 0], [TAU, 0])], [1, true, line2(0, 1, [TAU, 0], [TAU, h])], [1, false, line2(0, 1, [0, 0], [0, h])]]] },
    { surface: { kind: 'plane', origin: [0, 0, 0], u_axis: [1, 0, 0], v_axis: [0, -1, 0] }, loops: [[[0, false, circle2((x, y) => [r * x, -r * y])]]] },
  ];
  return { solid: record(V, edges, faces), volume: Math.PI * r * r * h / 3, area: Math.PI * r * (r + Math.hypot(r, h)) };
}

export const SOLIDS = {
  'box (planes, lines)': () => box(),
  'box (planes through three points)': () => box(30, 20, 10, { surface: 'plane_through' }),
  'box (spline faces, polyline edges)': () => box(30, 20, 10, { surface: 'spline', edge: 'polyline' }),
  'cylinder (rational circle edges)': () => cylinder(),
  'cylinder (a placed revolution)': () => cylinder(10, 25, { side: 'placed_revolution' }),
  'cylinder (rims as intersection curves)': () => cylinder(10, 25, { rim: 'surface_intersection' }),
  sphere: () => sphere(),
  torus: () => torus(),
  'cone to a point': () => cone(),
};

export const TETRA = { positions: [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]], triangles: [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]] };

// ---------------------------------------------------------------- packages

const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zipFile(entries) {
  const parts = [], cd = [];
  let off = 0;
  for (const [name, data] of entries) {
    const nm = Buffer.from(name), raw = Buffer.from(data), comp = zlib.deflateRawSync(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc(raw), 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc(raw), 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    cd.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cdBuf = Buffer.concat(cd), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}

/** A package with a saved model: bodies = [{ name, bytes, feature?, component?, modelBody? (more record fields), faceNames? }]. */
export function makeDesign({ name = 'Fixture', format = 69, bodies = [], document = {}, cache = true, manifest = {}, extra = [] } = {}) {
  const doc = Buffer.from(JSON.stringify({ format: 'solidcraft/' + format, name, units: 'mm', features: bodies.map((b, i) => ({ id: i + 1, name: 'Make ' + b.name, type: 'box' })), ...document }));
  const entries = [['container.json', JSON.stringify({ format: 'solidcraft-container/1' })], ['document.json', doc], ...extra];
  if (cache && bodies.length) {
    const data = Buffer.concat(bodies.map((b) => b.bytes));
    let off = 0;
    const slices = bodies.map((b) => { const s = [off, b.bytes.length]; off += b.bytes.length; return s; });
    const model = {
      app: '0.50.0', format: 'solidcraft-model-cache/10', document: sha(doc), payload: sha(data), slices, shares: [], bodies: bodies.map((_, i) => [i]),
      model: {
        features: [{ id: 1, state: 0 }], states: [{ bodies: [[0, bodies.length]] }],
        model_bodies: bodies.map((b, i) => ({ name: b.name, feature: b.feature ?? i + 1, component: b.component ?? 0, names: i, body: i, ...(b.modelBody || {}) })),
        names: bodies.map((b) => ({ faces: b.faceNames || [], info: [] })),
      },
      ...manifest,
    };
    entries.push(['cache/model.json', JSON.stringify(model)], ['cache/bodies.bin', data]);
  }
  return zipFile(entries);
}
