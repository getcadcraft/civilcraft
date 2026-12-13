/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * core.js — shared parts of the mesh / scene readers (CVT.3 lane B, 0.14): the neutral scene every reader returns, a small XML
 * parser, inflate, matrices. DOM-free; files are untrusted (counts and indices checked, caps).
 *
 *   scene = { format, up: 'y' | 'z', unit: metres per file unit | null, meshes: [mesh], points: points | null, notes: {text: n}, info: {} }
 *   mesh  = { name, P: Float64Array (x y z per vertex), counts: Int32Array (corners per face), idx: Int32Array (vertex index per corner),
 *             colors?: Float32Array (r g b a per vertex, sRGB 0-1), faceColors?: Float32Array (r g b a per face, sRGB 0-1) }
 *   points = { P: Float32Array (x y z), C: Uint8Array (r g b per point) | null, count, shown, of }
 * Transforms are baked into P by the readers (an instance of a shared mesh is written out again).
 */
export const LIMITS = { vertices: 20000000, faces: 20000000, bytes: 512 * 1048576, xmlDepth: 200 };
export class MeshFmtError extends Error { constructor(msg) { super(msg); this.name = 'MeshFmtError'; } }
export const bad = (fmt, why) => new MeshFmtError(`This ${fmt} file is damaged: ${why}.`);
export const note = (scene, text, n = 1) => { scene.notes[text] = (scene.notes[text] || 0) + n; };
export const newScene = (format, up = 'z', unit = null) => ({ format, up, unit, meshes: [], points: null, notes: {}, info: {} });

export const u8 = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b));
export const dvOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const asText = (b, enc = 'utf-8') => new TextDecoder(enc, { fatal: false }).decode(b);
export const startsWith = (b, s, at = 0) => { for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false; return true; };

/** zlib / gzip / raw-deflate → bytes. `kind`: 'deflate' (zlib), 'gzip', 'deflate-raw'. */
export async function inflate(bytes, kind = 'deflate') {
  const b = u8(bytes);
  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream(kind);
    const w = ds.writable.getWriter(); w.write(b).catch(() => {}); w.close().catch(() => {});
    const out = []; let n = 0; const r = ds.readable.getReader();
    for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; if (n > LIMITS.bytes * 2) throw new MeshFmtError('This file inflates to far more than it should.'); }
    const res = new Uint8Array(n); let o = 0; for (const c of out) { res.set(c, o); o += c.length; } return res;
  }
  const z = await import('node:zlib');   // node (tests)
  const f = kind === 'gzip' ? z.gunzipSync : kind === 'deflate-raw' ? z.inflateRawSync : z.inflateSync;
  return new Uint8Array(f(b));
}
export const isGzip = (b) => b[0] === 0x1f && b[1] === 0x8b;

// ------------------------------------------------------------------------------------------------- matrices (row-vector, 4x4 flat, translation in 12..14)
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** a·b: apply a first, then b (row-vector convention: p' = p·M) */
export function mmul(a, b) { const o = new Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let s = 0; for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c]; o[r * 4 + c] = s; } return o; }
export const xform = (m, x, y, z) => [x * m[0] + y * m[4] + z * m[8] + m[12], x * m[1] + y * m[5] + z * m[9] + m[13], x * m[2] + y * m[6] + z * m[10] + m[14]];
export const detOf = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
export function applyMatrix(P, m) { for (let i = 0; i < P.length; i += 3) { const q = xform(m, P[i], P[i + 1], P[i + 2]); P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2]; } }
/** reverse every face's winding (a mirroring matrix turns faces inside out) */
export function flipFaces(counts, idx) { let s = 0; for (let f = 0; f < counts.length; f++) { const n = counts[f]; for (let a = s, b = s + n - 1; a < b; a++, b--) { const t = idx[a]; idx[a] = idx[b]; idx[b] = t; } s += n; } }
/** translation / rotation (axis, angle) / scale as matrices */
export const Tm = (x, y, z) => { const m = I4(); m[12] = x; m[13] = y; m[14] = z; return m; };
export const Sm = (x, y, z) => { const m = I4(); m[0] = x; m[5] = y; m[10] = z; return m; };
export function Rm(ax, ay, az, ang) {
  const l = Math.hypot(ax, ay, az) || 1; const x = ax / l, y = ay / l, z = az / l, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
}

/** A mesh from growing arrays. */
export class MeshBuilder {
  constructor(name) { this.name = name; this.P = []; this.counts = []; this.idx = []; this.col = null; this.fcol = null; }
  v(x, y, z) { this.P.push(x, y, z); return this.P.length / 3 - 1; }
  f(ids, rgba) { if (ids.length < 3) return; this.counts.push(ids.length); for (const i of ids) this.idx.push(i); if (rgba) { if (!this.fcol) { this.fcol = []; for (let k = 0; k < this.counts.length - 1; k++) this.fcol.push(0.8, 0.8, 0.8, 1); } this.fcol.push(...rgba); } else if (this.fcol) this.fcol.push(0.8, 0.8, 0.8, 1); }
  done(matrix) {
    if (!this.counts.length) return null;
    const m = { name: this.name, P: Float64Array.from(this.P), counts: Int32Array.from(this.counts), idx: Int32Array.from(this.idx) };
    if (this.fcol) m.faceColors = Float32Array.from(this.fcol);
    if (this.col) m.colors = Float32Array.from(this.col);
    if (matrix) { applyMatrix(m.P, matrix); if (detOf(matrix) < 0) flipFaces(m.counts, m.idx); }
    return m;
  }
}
/** Check a finished mesh: every index inside, no NaN. Drops bad faces (counted). */
export function sane(mesh, scene) {
  const nv = mesh.P.length / 3; let bad = 0; const keep = []; let s = 0;
  for (let f = 0; f < mesh.counts.length; f++) { const n = mesh.counts[f]; let ok = n >= 3; for (let k = 0; k < n && ok; k++) { const i = mesh.idx[s + k]; if (!(i >= 0 && i < nv)) ok = false; } if (ok) keep.push(f); else bad++; s += n; }
  for (let i = 0; i < mesh.P.length; i++) if (!Number.isFinite(mesh.P[i])) { mesh.P[i] = 0; }
  if (!bad) return mesh;
  note(scene, 'faces that pointed outside the vertex list were left out', bad);
  const cs = [], ix = [], fc = []; s = 0; const starts = []; for (let f = 0; f < mesh.counts.length; f++) { starts.push(s); s += mesh.counts[f]; }
  for (const f of keep) { cs.push(mesh.counts[f]); for (let k = 0; k < mesh.counts[f]; k++) ix.push(mesh.idx[starts[f] + k]); if (mesh.faceColors) fc.push(...mesh.faceColors.subarray(f * 4, f * 4 + 4)); }
  mesh.counts = Int32Array.from(cs); mesh.idx = Int32Array.from(ix); if (mesh.faceColors) mesh.faceColors = Float32Array.from(fc);
  return mesh.counts.length ? mesh : null;
}
/** Bounding box of a scene's meshes + points: { min, max, tris } (tris = triangle count after fan-triangulation). */
export function measure(scene) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; let tris = 0, faces = 0, verts = 0;
  for (const m of scene.meshes) { verts += m.P.length / 3; faces += m.counts.length; for (const n of m.counts) tris += n - 2; for (let i = 0; i < m.P.length; i += 3) for (let k = 0; k < 3; k++) { if (m.P[i + k] < mn[k]) mn[k] = m.P[i + k]; if (m.P[i + k] > mx[k]) mx[k] = m.P[i + k]; } }
  let pts = 0; if (scene.points) { pts = scene.points.count; const P = scene.points.P; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < mn[k]) mn[k] = P[i + k]; if (P[i + k] > mx[k]) mx[k] = P[i + k]; } }
  return { min: mn, max: mx, tris, faces, verts, points: pts, meshes: scene.meshes.length };
}

// ------------------------------------------------------------------------------------------------- XML
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unent = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m))));
/** → { tag, attrs, kids: [node], text } ; throws on a document that is not well formed enough to read. */
export function parseXml(text) {
  const root = { tag: '#doc', attrs: {}, kids: [], text: '' }; const stack = [root]; let i = 0; const n = text.length;
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) { stack[stack.length - 1].text += unent(text.slice(i)); break; }
    if (lt > i) stack[stack.length - 1].text += unent(text.slice(i, lt));
    if (text.startsWith('<!--', lt)) { const e = text.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    if (text.startsWith('<![CDATA[', lt)) { const e = text.indexOf(']]>', lt); if (e < 0) break; stack[stack.length - 1].text += text.slice(lt + 9, e); i = e + 3; continue; }
    if (text[lt + 1] === '?' || text[lt + 1] === '!') { let e = text.indexOf('>', lt); if (text.startsWith('<!DOCTYPE', lt) && text.indexOf('[', lt) >= 0 && text.indexOf('[', lt) < e) e = text.indexOf(']>', lt) + 1; if (e < 0) break; i = e + 1; continue; }
    const gt = text.indexOf('>', lt); if (gt < 0) break;
    let body = text.slice(lt + 1, gt);
    if (body[0] === '/') { if (stack.length > 1) stack.pop(); i = gt + 1; continue; }
    const self = body.endsWith('/'); if (self) body = body.slice(0, -1);
    const m = /^([^\s/>]+)/.exec(body); const tag = m[1]; const attrs = {};
    const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; re.lastIndex = m[0].length; let a;
    while ((a = re.exec(body))) attrs[a[1]] = unent(a[3] ?? a[4]);
    const node = { tag, attrs, kids: [], text: '' }; stack[stack.length - 1].kids.push(node);
    if (!self) { if (stack.length > LIMITS.xmlDepth) throw new MeshFmtError('This XML file nests too deeply.'); stack.push(node); }
    i = gt + 1;
  }
  return root;
}
export const kid = (n, tag) => n.kids.find((k) => k.tag === tag) || null;
export const kids = (n, tag) => n.kids.filter((k) => k.tag === tag);
export const nums = (s) => { const m = String(s || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[-+]?(?:inf|nan)/gi); return m ? m.map(Number) : []; };
export const b64 = (s) => { const t = String(s).replace(/\s+/g, ''); if (typeof atob === 'function') { const x = atob(t); const o = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x.charCodeAt(i); return o; } return new Uint8Array(Buffer.from(t, 'base64')); };

/** Fan-triangulate-free ear clipping is left to the app; this helper turns an n-gon index list into triangles (convex fan). */
export const fan = (ids) => { const o = []; for (let k = 1; k + 1 < ids.length; k++) o.push([ids[0], ids[k], ids[k + 1]]); return o; };
export const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Join meshes into one (face colours kept; a mesh without colours gets `fallback`). */
export function mergeMeshes(list, name, fallback = [0.8, 0.8, 0.8, 1]) {
  let nv = 0, nf = 0, nc = 0, anyFC = false, anyVC = false;
  for (const m of list) { nv += m.P.length / 3; nf += m.counts.length; nc += m.idx.length; if (m.faceColors) anyFC = true; if (m.colors) anyVC = true; }
  const o = { name, P: new Float64Array(nv * 3), counts: new Int32Array(nf), idx: new Int32Array(nc) };
  if (anyFC) o.faceColors = new Float32Array(nf * 4); if (anyVC && !anyFC) o.colors = new Float32Array(nv * 4);
  let v = 0, f = 0, c = 0;
  for (const m of list) {
    const mv = m.P.length / 3; o.P.set(m.P, v * 3); o.counts.set(m.counts, f);
    for (let i = 0; i < m.idx.length; i++) o.idx[c + i] = m.idx[i] + v;
    if (o.faceColors) for (let i = 0; i < m.counts.length; i++) for (let k = 0; k < 4; k++) o.faceColors[(f + i) * 4 + k] = m.faceColors ? m.faceColors[i * 4 + k] : fallback[k];
    if (o.colors) for (let i = 0; i < mv; i++) for (let k = 0; k < 4; k++) o.colors[(v + i) * 4 + k] = m.colors ? m.colors[i * 4 + k] : fallback[k];
    v += mv; f += m.counts.length; c += m.idx.length;
  }
  return o;
}
/** UV sphere / cylinder / cone / box as MeshBuilders' arrays (unit shapes about the origin, Y up as VRML draws them). */
export function primitive(kind, a = {}) {
  const mb = new MeshBuilder(kind); const seg = 24;
  if (kind === 'box') { const [sx, sy, sz] = (a.size || [2, 2, 2]).map((x) => x / 2); const V = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]; for (const v of V) mb.v(v[0] * sx, v[1] * sy, v[2] * sz); for (const f of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]) mb.f(f); }
  else if (kind === 'sphere') { const r = a.radius ?? 1, rings = 12; const top = mb.v(0, r, 0); const rows = []; for (let i = 1; i < rings; i++) { const th = Math.PI * i / rings; const row = []; for (let j = 0; j < seg; j++) { const ph = 2 * Math.PI * j / seg; row.push(mb.v(r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), -r * Math.sin(th) * Math.sin(ph))); } rows.push(row); } const bot = mb.v(0, -r, 0);
    for (let j = 0; j < seg; j++) mb.f([top, rows[0][(j + 1) % seg], rows[0][j]]); for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < seg; j++) mb.f([rows[i][j], rows[i][(j + 1) % seg], rows[i + 1][(j + 1) % seg], rows[i + 1][j]]); for (let j = 0; j < seg; j++) mb.f([bot, rows[rows.length - 1][j], rows[rows.length - 1][(j + 1) % seg]]); }
  else if (kind === 'cylinder' || kind === 'cone') { const r = a.radius ?? 1, h = (a.height ?? 2) / 2, cone = kind === 'cone'; const lo = [], hi = []; for (let j = 0; j < seg; j++) { const ph = 2 * Math.PI * j / seg; lo.push(mb.v(r * Math.cos(ph), -h, -r * Math.sin(ph))); if (!cone) hi.push(mb.v(r * Math.cos(ph), h, -r * Math.sin(ph))); } const apex = cone ? mb.v(0, h, 0) : -1;
    for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; if (cone) mb.f([lo[j], apex, lo[k]].reverse()); else mb.f([lo[j], lo[k], hi[k], hi[j]]); } if (a.bottom !== false) mb.f([...lo].reverse().reverse().slice().reverse()); if (!cone && a.top !== false) mb.f(hi); }
  return mb;
}
