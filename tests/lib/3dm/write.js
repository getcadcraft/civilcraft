/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: file-format text only; the app words what a person reads. */
/**
 * write.js — cc-3dm (MW.948): a .3dm file (archive version 50, opened by version 5 and later) from plain exact geometry:
 * B-reps with trims, NURBS curves and surfaces, meshes, layers and object names and colors. DOM-free, no dependency. The
 * chunk and record layouts are the ones read.js / objects.js read, written the other way round. Every number is 64-bit
 * except a mesh's vertex list (32-bit, as the format's plain mesh record holds it).
 *
 *   write3dm({ application, tolerance, layers: [{ name, color [r,g,b] }], objects: [object] }) → Uint8Array   (millimeters)
 *     object = { name?, layer? (index), color? [r,g,b] } and one of
 *       { type: 'brep', brep }   { type: 'curve', curve }   { type: 'surface', surface }
 *       { type: 'mesh', positions (x y z …), indices (triangles) }
 *   curve   = { kind: 'line', a, b, t: [t0, t1] }
 *           | { kind: 'arc', o, x, y, r, t: [a0, a1] }              (angles in radians, the parameter is the angle)
 *           | { kind: 'nurbs', deg, knots (full, clamped), cvs, w | null }
 *     (a curve in a face's (u, v) has 2 numbers a point; pass dim: 2 on its lines)
 *   surface = { kind: 'plane', o, x, y, u: [a, b], v: [c, d] }      point = o + u x + v y
 *           | { kind: 'rev', o, z, x, angle: [a0, a1], profile: curve }   the profile turned about (o, z), u = angle from x
 *           | { kind: 'nurbs', degU, degV, knotsU, knotsV (full), cvs [u][v], w [u][v] | null }
 *   brep    = { vertices: [{ p, tol }], edges: [{ curve, vi: [v0, v1], tol }], surfaces: [surface],
 *               faces: [{ surface (index), rev (the face's normal is against the surface's), loops: [{ outer, trims:
 *                 [{ curve (in (u, v), running the way the loop goes), edge (index, -1 for a point of the surface),
 *                    vertices: [start, end], rev (against the edge's direction), iso (0 … 6), tol }] }] }] }
 */
export const VERSION = 50;
/** The layout revision the records below follow (a date, as the format numbers its writers). */
const LAYOUT = 201004095;
const UNSET = -1.23432101234321e+308;

const TC = {
  SHORT: 0x80000000, CRC: 0x8000, COMMENT: 0x00000001, END: 0x00007fff, ANON: 0x40008000,
  PROPERTIES: 0x10000014, SETTINGS: 0x10000015, BITMAP: 0x10000016, MAPPING: 0x10000025, MATERIAL: 0x10000010, LINETYPE: 0x10000023,
  LAYER: 0x10000011, GROUP: 0x10000018, FONT: 0x10000019, DIMSTYLE: 0x10000020, LIGHT: 0x10000012, HATCH: 0x10000022, IDEF: 0x10000021,
  OBJECT: 0x10000013, HISTORY: 0x10000026, ENDOFTABLE: 0xffffffff,
  LAYER_RECORD: 0x20008050, OBJECT_RECORD: 0x20008070, UNITS: 0x20008031, APPLICATION: 0x20008024, ONVERSION: 0xa0000026,
  RECORD_TYPE: 0x82000071, ATTRIBUTES: 0x02008072, RECORD_END: 0x8200007f,
  CLASS: 0x00027ffa, CLASS_UUID: 0x0002fffb, CLASS_DATA: 0x0002fffc, CLASS_END: 0x80027fff,
};

const CLASS = {
  nurbsCurve: '4ED7D4DD-E947-11D3-BFE5-0010830122F0', lineCurve: '4ED7D4DB-E947-11D3-BFE5-0010830122F0',
  arcCurve: 'CF33BE2A-09B4-11D4-BFFB-0010830122F0', nurbsSurface: '4ED7D4DE-E947-11D3-BFE5-0010830122F0',
  planeSurface: '4ED7D4DF-E947-11D3-BFE5-0010830122F0', revSurface: 'A16220D3-163B-11D4-8000-0010830122F0',
  brep: '60B5DBC5-E660-11D3-BFE4-0010830122F0', mesh: '4ED7D4E4-E947-11D3-BFE5-0010830122F0', layer: '95809813-E985-11D3-BFE5-0010830122F0',
};
/** ON::object_type */
const TYPE = { curve: 4, surface: 8, brep: 0x10, mesh: 0x20 };

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();

/** Bytes with chunks: a chunk's length is patched when it closes; its CRC covers the bytes written into it directly (not its sub-chunks). */
class Out {
  constructor() { this.buf = new Uint8Array(1 << 16); this.dv = new DataView(this.buf.buffer); this.n = 0; this.open = []; }
  room(k) {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2; while (size < this.n + k) size *= 2;
    const b = new Uint8Array(size); b.set(this.buf.subarray(0, this.n)); this.buf = b; this.dv = new DataView(b.buffer);
  }
  own(from) {   // bytes from `from` to here belong to the open chunk's CRC
    const c = this.open[this.open.length - 1];
    if (!c || !c.crc) return;
    let x = c.sum;
    for (let i = from; i < this.n; i++) x = CRC_TABLE[(x ^ this.buf[i]) & 0xff] ^ (x >>> 8);
    c.sum = x >>> 0;
  }
  bytes(a) { this.room(a.length); const at = this.n; this.buf.set(a, at); this.n += a.length; this.own(at); }
  num(size, set, v) { this.room(size); const at = this.n; this.dv[set](at, v, true); this.n += size; this.own(at); }
  u8(v) { this.num(1, 'setUint8', v); }
  bool(v) { this.u8(v ? 1 : 0); }
  i16(v) { this.num(2, 'setInt16', v); }
  i32(v) { this.num(4, 'setInt32', v); }
  u32(v) { this.num(4, 'setUint32', v >>> 0); }
  f32(v) { this.num(4, 'setFloat32', v); }
  f64(v) { if (!Number.isFinite(v)) throw new Error('3dm.number'); this.num(8, 'setFloat64', v); }
  f64s(a) { for (const v of a) this.f64(v); }
  point(p) { this.f64(p[0]); this.f64(p[1]); this.f64(p.length > 2 ? p[2] : 0); }
  interval(t) { this.f64(t[0]); this.f64(t[1]); }
  emptyBox() { this.f64s([1, 0, 0, -1, 0, 0]); }   // "not set": readers work it out from the geometry
  uuid(s) {
    const h = s.replace(/-/g, '');
    this.u32(parseInt(h.slice(0, 8), 16)); this.num(2, 'setUint16', parseInt(h.slice(8, 12), 16)); this.num(2, 'setUint16', parseInt(h.slice(12, 16), 16));
    for (let i = 16; i < 32; i += 2) this.u8(parseInt(h.slice(i, i + 2), 16));
  }
  wstring(s) {
    s = String(s ?? '');
    if (!s) { this.u32(0); return; }
    this.u32(s.length + 1);
    for (let i = 0; i < s.length; i++) this.num(2, 'setUint16', s.charCodeAt(i));
    this.num(2, 'setUint16', 0);
  }
  u64(v) { this.u32(v % 4294967296); this.u32(Math.floor(v / 4294967296)); }
  /** A chunk of typecode `tc` around what `body` writes. */
  chunk(tc, body) {
    // the header is not part of the parent's CRC
    const parent = this.open[this.open.length - 1], keep = parent && parent.crc;
    if (parent) parent.crc = false;
    this.u32(tc); const at = this.n; this.u64(0);
    const c = { crc: !!(tc & TC.CRC), sum: 0xffffffff };
    this.open.push(c);
    body();
    this.open.pop();
    if (c.crc) this.u32((c.sum ^ 0xffffffff) >>> 0);
    const len = this.n - at - 8;
    this.dv.setUint32(at, len % 4294967296, true); this.dv.setUint32(at + 4, Math.floor(len / 4294967296), true);
    if (parent) parent.crc = keep;
  }
  short(tc, v) {
    const parent = this.open[this.open.length - 1], keep = parent && parent.crc;
    if (parent) parent.crc = false;
    this.u32(tc); this.u64(v);
    if (parent) parent.crc = keep;
  }
  done() { return this.buf.slice(0, this.n); }
}

/** One class record: its id, its data, the closing mark. */
function record(o, cls, data) {
  o.chunk(TC.CLASS, () => {
    o.chunk(TC.CLASS_UUID, () => o.uuid(CLASS[cls]));
    o.chunk(TC.CLASS_DATA, data);
    o.short(TC.CLASS_END, 0);
  });
}

// ---------------------------------------------------------------------------------------------------------- curves

const knotsOut = (o, knots) => { o.i32(knots.length - 2); for (let i = 1; i < knots.length - 1; i++) o.f64(knots[i]); };   // the format drops the two end knots

function curve(o, c) {
  if (c.kind === 'line') {
    record(o, 'lineCurve', () => { o.u8(0x10); o.point(c.a); o.point(c.b); o.interval(c.t); o.i32(c.dim === 2 ? 2 : 3); });
  } else if (c.kind === 'arc') {
    record(o, 'arcCurve', () => {
      const x = c.x, y = c.y, z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const at = (a) => [0, 1, 2].map((k) => c.o[k] + c.r * (x[k] * Math.cos(a) + y[k] * Math.sin(a)));
      o.u8(0x10);
      plane(o, c.o, x, y, z);
      o.f64(c.r);
      o.point(at(0)); o.point(at(Math.PI / 2)); o.point(at(Math.PI));
      o.interval(c.t); o.interval(c.t); o.i32(3);
    });
  } else {
    record(o, 'nurbsCurve', () => {
      const n = c.cvs.length, dim = c.cvs[0].length, rat = !!c.w;
      o.u8(0x10); o.i32(dim); o.i32(rat ? 1 : 0); o.i32(c.deg + 1); o.i32(n); o.i32(0); o.i32(0); o.emptyBox();
      knotsOut(o, c.knots);
      o.i32(n);
      for (let i = 0; i < n; i++) { const w = rat ? c.w[i] : 1; for (let k = 0; k < dim; k++) o.f64(c.cvs[i][k] * w); if (rat) o.f64(w); }
    });
  }
}

// -------------------------------------------------------------------------------------------------------- surfaces

function plane(o, origin, x, y, z) {
  o.point(origin); o.point(x); o.point(y); o.point(z);
  o.f64(z[0]); o.f64(z[1]); o.f64(z[2]); o.f64(-(z[0] * origin[0] + z[1] * origin[1] + z[2] * origin[2]));
}

function surface(o, s) {
  if (s.kind === 'plane') {
    record(o, 'planeSurface', () => {
      const x = s.x, y = s.y, z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      o.u8(0x11); plane(o, s.o, x, y, z);
      o.interval(s.u); o.interval(s.v); o.interval(s.u); o.interval(s.v);
    });
  } else if (s.kind === 'rev') {
    record(o, 'revSurface', () => {
      o.u8(0x20);
      o.point(s.o); o.point([s.o[0] + s.z[0], s.o[1] + s.z[1], s.o[2] + s.z[2]]);
      o.interval(s.angle); o.interval(s.angle); o.emptyBox(); o.i32(0); o.u8(1);
      curve(o, s.profile);
    });
  } else {
    record(o, 'nurbsSurface', () => {
      const nu = s.cvs.length, nv = s.cvs[0].length, rat = !!s.w;
      o.u8(0x10); o.i32(3); o.i32(rat ? 1 : 0); o.i32(s.degU + 1); o.i32(s.degV + 1); o.i32(nu); o.i32(nv); o.i32(0); o.i32(0); o.emptyBox();
      knotsOut(o, s.knotsU); knotsOut(o, s.knotsV);
      o.i32(nu * nv);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const w = rat ? s.w[i][j] : 1; for (let k = 0; k < 3; k++) o.f64(s.cvs[i][j][k] * w); if (rat) o.f64(w); }
    });
  }
}

// ----------------------------------------------------------------------------------------------------------- B-rep

const intArray = (o, a) => { o.i32(a.length); for (const v of a) o.i32(v); };
const list = (o, minor, items, item, after) => o.chunk(TC.ANON, () => { o.u8(0x10 | minor); o.i32(items.length); items.forEach(item); if (after) after(); });
const domainOf = (c) => (c.kind === 'nurbs' ? [c.knots[c.deg], c.knots[c.knots.length - 1 - c.deg]] : c.t);

function brep(o, b) {
  // flatten: trims and loops are numbered over the whole body; an edge lists its trims, a vertex its edges
  const c2 = [], T = [], L = [], F = [];
  const edgeTrims = b.edges.map(() => []);
  b.faces.forEach((f, fi) => {
    const li = [];
    for (const loop of f.loops) {
      const ti = [];
      for (const t of loop.trims) {
        const i = T.length;
        T.push({ ...t, c2i: c2.length, li: L.length, fi });
        c2.push(t.curve);
        if (t.edge >= 0) edgeTrims[t.edge].push(i);
        ti.push(i);
      }
      li.push(L.length);
      L.push({ ti, type: loop.outer ? 1 : 2, fi });
    }
    F.push({ li, si: f.surface, rev: !!f.rev });
  });
  const vertexEdges = b.vertices.map(() => []);
  b.edges.forEach((e, i) => { vertexEdges[e.vi[0]].push(i); vertexEdges[e.vi[1]].push(i); });
  const trimType = (t) => (t.edge < 0 ? 4 : edgeTrims[t.edge].length === 1 ? 1 : edgeTrims[t.edge].some((j) => T[j] !== t && T[j].li === t.li) ? 3 : 2);
  const array = (items, write) => o.chunk(TC.ANON, () => { o.u8(0x10); o.i32(items.length); for (const x of items) { o.i32(1); write(o, x); } });

  o.u8(0x32);
  array(c2, curve);
  array(b.edges.map((e) => e.curve), curve);
  array(b.surfaces, surface);
  list(o, 0, b.vertices, (v, i) => { o.i32(i); o.point(v.p); intArray(o, vertexEdges[i]); o.f64(v.tol); });
  list(o, 0, b.edges, (e, i) => {
    const d = domainOf(e.curve);
    o.i32(i); o.i32(i); o.i32(0); o.interval(d); o.i32(e.vi[0]); o.i32(e.vi[1]); intArray(o, edgeTrims[i]); o.f64(e.tol); o.interval(d);
  });
  list(o, 0, T, (t, i) => {
    const d = domainOf(t.curve);
    o.i32(i); o.i32(t.c2i); o.interval(d); o.i32(t.edge < 0 ? -1 : t.edge); o.i32(t.vertices[0]); o.i32(t.vertices[1]); o.i32(t.rev ? 1 : 0);
    o.i32(trimType(t)); o.i32(t.iso || 0); o.i32(t.li); o.f64(t.tol); o.f64(t.tol); o.interval(d);
    for (let k = 0; k < 8; k++) o.u8(0);
    for (let k = 0; k < 24; k++) o.u8(0);
    o.f64(UNSET); o.f64(UNSET);
  });
  list(o, 0, L, (l, i) => { o.i32(i); intArray(o, l.ti); o.i32(l.type); o.i32(l.fi); });
  list(o, 1, F, (f, i) => { o.i32(i); intArray(o, f.li); o.i32(f.si); o.i32(f.rev ? 1 : 0); o.i32(0); }, () => { for (let i = 0; i < F.length * 16; i++) o.u8(0); });
  o.emptyBox();
  for (let k = 0; k < 2; k++) o.chunk(TC.ANON, () => { for (let i = 0; i < F.length; i++) o.u8(0); });   // no saved render or analysis meshes
  o.i32(0);   // whether the body is closed: the reading program works it out
}

// ------------------------------------------------------------------------------------------------------------ mesh

function crc32(bytes) { let x = 0xffffffff; for (let i = 0; i < bytes.length; i++) x = CRC_TABLE[(x ^ bytes[i]) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; }

function mesh(o, m) {
  const P = m.positions, I = m.indices, nv = P.length / 3, nf = I.length / 3;
  const size = nv < 256 ? 1 : nv < 65536 ? 2 : 4;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const V = new Uint8Array(nv * 12), dv = new DataView(V.buffer);
  for (let i = 0; i < nv * 3; i++) {
    if (!Number.isFinite(P[i])) throw new Error('3dm.number');
    dv.setFloat32(i * 4, P[i], true);
    const v = Math.fround(P[i]); if (v < lo[i % 3]) lo[i % 3] = v; if (v > hi[i % 3]) hi[i % 3] = v;
  }
  const stored = (bytes) => { o.u32(bytes ? bytes.length : 0); if (bytes) { o.u32(crc32(bytes)); o.u8(0); o.bytes(bytes); } };
  record(o, 'mesh', () => {
    o.u8(0x30); o.i32(nv); o.i32(nf);
    for (let i = 0; i < 10; i++) o.f64(UNSET);
    for (const v of [...lo, ...hi]) o.f32(v);
    for (const v of [1, 1, 1, -1, -1, -1, 1, 1, -1, -1]) o.f32(v);   // normal and texture boxes: not set
    o.i32(-1);      // closed or not: not worked out
    o.u8(0);        // no meshing settings
    for (let i = 0; i < 4; i++) o.u8(0);
    o.i32(size);
    const put = size === 1 ? (v) => o.u8(v) : size === 2 ? (v) => o.num(2, 'setUint16', v) : (v) => o.i32(v);
    for (let i = 0; i < nf; i++) { put(I[i * 3]); put(I[i * 3 + 1]); put(I[i * 3 + 2]); put(I[i * 3 + 2]); }   // a triangle repeats its third corner
    stored(nv ? V : null);
    for (let i = 0; i < 4; i++) stored(null);   // normals, texture points, curvatures, colors
  });
}

// ------------------------------------------------------------------------------------------------------- the file

/** A repeatable object id from its place in the file. */
const idOf = (kind, i) => '4D573934-' + kind.toString(16).padStart(4, '0') + '-4CC0-9D00-' + (i + 1).toString(16).padStart(12, '0');

export function write3dm({ application = 'CadCraft', tolerance = 0.001, layers = [], objects = [] } = {}) {
  const o = new Out();
  const text = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0x7f);
  o.bytes(text('3D Geometry File Format ' + String(VERSION).padStart(8, ' ')));
  o.chunk(TC.COMMENT, () => o.bytes(text('Written by ' + application + '\n\x1a\0')));
  const table = (tc, body) => o.chunk(tc, () => { if (body) body(); o.short(TC.ENDOFTABLE, 0); });
  table(TC.PROPERTIES, () => {
    o.short(TC.ONVERSION, LAYOUT);
    o.chunk(TC.APPLICATION, () => { o.u8(0x10); o.wstring(application); o.wstring('https://getcadcraft.com'); o.wstring(''); });
  });
  table(TC.SETTINGS, () => {
    o.chunk(TC.UNITS, () => {
      o.i32(102); o.i32(2);   // millimeters
      o.f64(tolerance); o.f64(Math.PI / 180); o.f64(0.01);
      o.i32(0); o.i32(3); o.f64(0.001); o.wstring('');
    });
  });
  for (const tc of [TC.BITMAP, TC.MAPPING, TC.MATERIAL, TC.LINETYPE]) table(tc);
  const lays = layers.length ? layers : [{ name: 'Default' }];
  table(TC.LAYER, () => {
    lays.forEach((l, i) => o.chunk(TC.LAYER_RECORD, () => record(o, 'layer', () => {
      const c = l.color || [0, 0, 0];
      o.u8(0x16); o.i32(0); o.i32(i); o.i32(-1); o.i32(-1); o.i32(0);
      o.u8(c[0]); o.u8(c[1]); o.u8(c[2]); o.u8(0); o.i16(0); o.i16(0); o.f64(0); o.f64(1);
      o.wstring(l.name || 'Default'); o.bool(true); o.i32(-1); o.u32(0); o.f64(0); o.bool(false);
      o.uuid(idOf(1, i)); o.uuid('00000000-0000-0000-0000-000000000000'); o.bool(true);
    })));
  });
  for (const tc of [TC.GROUP, TC.FONT, TC.DIMSTYLE, TC.LIGHT, TC.HATCH, TC.IDEF]) table(tc);
  table(TC.OBJECT, () => {
    objects.forEach((x, i) => o.chunk(TC.OBJECT_RECORD, () => {
      if (!TYPE[x.type]) throw new Error('3dm.type');
      o.short(TC.RECORD_TYPE, TYPE[x.type]);
      if (x.type === 'brep') record(o, 'brep', () => brep(o, x.brep));
      else if (x.type === 'curve') curve(o, x.curve);
      else if (x.type === 'surface') surface(o, x.surface);
      else mesh(o, x);
      o.chunk(TC.ATTRIBUTES, () => {
        o.u8(0x20); o.uuid(idOf(2, i)); o.i32(x.layer || 0);
        // items in rising order, only those that differ from the default
        if (x.name) { o.u8(1); o.wstring(x.name); }
        if (x.color) { o.u8(6); o.u8(x.color[0]); o.u8(x.color[1]); o.u8(x.color[2]); o.u8(0); o.u8(13); o.u8(1); }
        o.u8(0);
      });
      o.short(TC.RECORD_END, 0);
    }));
  });
  table(TC.HISTORY);
  o.chunk(TC.END, () => o.u64(o.n + 8));   // the file's own length
  return o.done();
}
