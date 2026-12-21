/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-vrml.js — VRML 97 (.wrl, ISO/IEC 14772-1; also gzip .wrz) and X3D XML (.x3d, ISO/IEC 19775) scene graphs (CVT.3). Read:
 * Group, Transform (translation, rotation, scale, scaleOrientation, center), Switch / LOD / Collision / Billboard / Anchor,
 * DEF / USE, Shape with Appearance › Material diffuseColor (and Color nodes), IndexedFaceSet (coordIndex, colorIndex, colorPerVertex,
 * ccw), Box, Sphere, Cylinder, Cone, IndexedTriangleSet, TriangleSet, IndexedQuadSet, ElevationGrid, PointSet. Transforms are baked.
 * VRML 1.0 ascii goes to read-vrml1.js (a state machine, MW.1194). Not read: textures, normals, lights, viewpoints, animation (ROUTE), PROTO instances, Inline files (counted).
 *   readVrml(bytes) / readX3d(bytes) → async scene   (Y up; metres, or the unit a file written by write-vrml.js names in its second line)
 */
import { readVrml1 } from './read-vrml1.js';
import { newScene, note, asText, u8, MeshBuilder, sane, bad, inflate, isGzip, parseXml, nums, I4, mmul, Tm, Sm, Rm, mergeMeshes, primitive, applyMatrix, detOf, flipFaces, xform } from './core.js';

// ------------------------------------------------------------------------------------------------- VRML text → node tree
function tokens(s) {
  const out = []; let i = 0; const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === ',') { i++; continue; }
    if (c === '#') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c === '{' || c === '}' || c === '[' || c === ']') { out.push(c); i++; continue; }
    if (c === '"') { let j = i + 1; while (j < n && s[j] !== '"') { if (s[j] === '\\') j++; j++; } out.push({ s: s.slice(i + 1, j) }); i = j + 1; continue; }
    let j = i; while (j < n && !' \t\n\r,{}[]#"'.includes(s[j])) j++;
    const w = s.slice(i, j); i = j;
    out.push(/^[-+]?(\d|\.\d)/.test(w) ? parseFloat(w) : w);
  }
  return out;
}
function parseVrml(text) {
  const T = tokens(text); let p = 0; const defs = new Map(); const sk = { protos: 0 };
  const isId = (t) => typeof t === 'string' && !'{}[]'.includes(t);
  function node() {
    let name = null; if (T[p] === 'DEF') { name = T[p + 1]; p += 2; }
    if (T[p] === 'USE') { const n = defs.get(T[p + 1]); p += 2; return n ? { type: n.type, fields: n.fields, use: true, def: T[p - 1] } : { type: 'NULL', fields: {} }; }
    const type = T[p++]; if (type === 'NULL') return null;
    if (T[p] !== '{') throw bad('VRML', 'a node has no body near ' + type);
    p++; const nd = { type, fields: {}, def: name }; if (name) defs.set(name, nd);
    while (p < T.length && T[p] !== '}') {
      if (T[p] === 'ROUTE') { p += 4; continue; }
      const fname = T[p++]; if (!isId(fname)) throw bad('VRML', 'a field name was expected');
      if (fname === 'exposedField' || fname === 'field' || fname === 'eventIn' || fname === 'eventOut') { /* inside a PROTO body: skip a declaration */ p += 2; if (fname !== 'eventIn' && fname !== 'eventOut') skipValue(); continue; }
      nd.fields[fname] = value();
    }
    p++; return nd;
  }
  function skipValue() { value(); }
  function value() {
    if (T[p] === '[') { p++; const a = []; while (p < T.length && T[p] !== ']') a.push(single()); p++; return a; }
    // a run of numbers / strings / bools makes a vector field; a node is a single value
    const first = single(); if (typeof first === 'object' && first && first.type) return first;
    const run = [first];
    while (p < T.length && (typeof T[p] === 'number' || (T[p] && typeof T[p] === 'object' && 's' in T[p]))) run.push(single());
    return run.length === 1 ? first : run;
  }
  function single() {
    const t = T[p];
    if (typeof t === 'number') { p++; return t; }
    if (t && typeof t === 'object' && 's' in t) { p++; return t.s; }
    if (t === 'TRUE') { p++; return true; } if (t === 'FALSE') { p++; return false; }
    if (t === 'DEF' || t === 'USE' || (isId(t) && T[p + 1] === '{')) return node();
    if (t === 'NULL') { p++; return null; }
    if (t === '[') return value();
    p++; return t;
  }
  const root = []; 
  while (p < T.length) {
    const t = T[p];
    if (t === 'PROTO' || t === 'EXTERNPROTO') { sk.protos++; p++; p++; if (T[p] === '[') { let d = 0; do { if (T[p] === '[') d++; if (T[p] === ']') d--; p++; } while (d > 0 && p < T.length); } if (t === 'PROTO' && T[p] === '{') { let d = 0; do { if (T[p] === '{') d++; if (T[p] === '}') d--; p++; } while (d > 0 && p < T.length); } else if (t === 'EXTERNPROTO') p++; continue; }
    if (t === 'ROUTE') { p += 4; continue; }
    if (t === 'DEF' || t === 'USE' || (isId(t) && T[p + 1] === '{')) { const n = node(); if (n) root.push(n); continue; }
    p++;
  }
  return { children: root, protos: sk.protos };
}

// ------------------------------------------------------------------------------------------------- X3D XML → the same tree
const X_CONTAINER = { Coordinate: 'coord', Color: 'color', ColorRGBA: 'color', Appearance: 'appearance', Material: 'material', IndexedFaceSet: 'geometry', Box: 'geometry', Extrusion: 'geometry', Sphere: 'geometry', Cylinder: 'geometry', Cone: 'geometry', IndexedTriangleSet: 'geometry', TriangleSet: 'geometry', IndexedQuadSet: 'geometry', QuadSet: 'geometry', ElevationGrid: 'geometry', PointSet: 'geometry', IndexedLineSet: 'geometry', IndexedTriangleStripSet: 'geometry', Normal: 'normal', TextureCoordinate: 'texCoord' };
const X_ARRAYS = new Set(['point', 'coordIndex', 'colorIndex', 'index', 'color', 'height', 'size', 'translation', 'rotation', 'scale', 'scaleOrientation', 'center', 'diffuseColor', 'radius', 'whichChoice', 'xDimension', 'zDimension', 'xSpacing', 'zSpacing', 'vertices', 'normalIndex', 'texCoordIndex']);
function fromXml(doc) {
  const defs = new Map();
  const conv = (e) => {
    if (e.attrs.USE) { const d = defs.get(e.attrs.USE); return d ? { type: d.type, fields: d.fields, use: true } : null; }
    const nd = { type: e.tag, fields: {}, def: e.attrs.DEF }; if (e.attrs.DEF) defs.set(e.attrs.DEF, nd);
    for (const [k, v] of Object.entries(e.attrs)) { if (k === 'DEF' || k === 'USE') continue; if (k === 'solid' || k === 'ccw' || k === 'colorPerVertex' || k === 'top' || k === 'bottom' || k === 'side') nd.fields[k] = v === 'true'; else if (X_ARRAYS.has(k) || /^[-+\d. eE,]+$/.test(v) && v.trim()) { const a = nums(v); nd.fields[k] = a.length === 1 && !['point', 'coordIndex', 'colorIndex', 'index', 'size', 'height'].includes(k) ? a[0] : a; } else nd.fields[k] = v; }
    const ch = [];
    for (const k of e.kids) { const c = conv(k); if (!c) continue; const cf = k.attrs.containerField || X_CONTAINER[k.tag]; if (cf && cf !== 'children') nd.fields[cf] = c; else ch.push(c); }
    if (ch.length) nd.fields.children = ch;
    return nd;
  };
  const scene = doc.kids.find((k) => k.tag === 'X3D')?.kids.find((k) => k.tag === 'Scene');
  if (!scene) throw bad('X3D', 'no <Scene> element');
  return { children: scene.kids.map(conv).filter(Boolean), protos: 0 };
}

// ------------------------------------------------------------------------------------------------- the scene graph → meshes
function build(tree, S, fmt) {
  const shapes = []; let inlines = 0;
  const tm = (f) => {
    const t = f.translation || [0, 0, 0], r = f.rotation || [0, 0, 1, 0], sc = f.scale || [1, 1, 1], so = f.scaleOrientation || [0, 0, 1, 0], c = f.center || [0, 0, 0];
    let m = Tm(-c[0], -c[1], -c[2]); m = mmul(m, Rm(so[0], so[1], so[2], -so[3])); m = mmul(m, Sm(sc[0], sc[1], sc[2])); m = mmul(m, Rm(so[0], so[1], so[2], so[3]));
    m = mmul(m, Rm(r[0], r[1], r[2], r[3])); m = mmul(m, Tm(c[0], c[1], c[2])); return mmul(m, Tm(t[0], t[1], t[2]));
  };
  const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const rgbOf = (c) => (Array.isArray(c) && c.length >= 3 ? [c[0], c[1], c[2], 1] : null);
  function geometry(g, color, name) {
    const f = g.fields; let mb = null; const rgba = color;
    switch (g.type) {
      case 'Box': mb = primitive('box', { size: f.size }); break;
      case 'Sphere': mb = primitive('sphere', { radius: f.radius }); break;
      case 'Cylinder': mb = primitive('cylinder', { radius: f.radius, height: f.height, top: f.top, bottom: f.bottom }); break;
      case 'Cone': mb = primitive('cone', { radius: f.bottomRadius, height: f.height, bottom: f.bottom }); break;
      case 'IndexedFaceSet': case 'IndexedTriangleSet': case 'IndexedQuadSet': case 'TriangleSet': case 'QuadSet': case 'IndexedTriangleStripSet': {
        const pts = f.coord && (f.coord.fields.point || f.coord.fields.point === 0 ? f.coord.fields.point : []); if (!pts || !pts.length) return null;
        mb = new MeshBuilder(name); mb.P = pts.slice(0, Math.floor(pts.length / 3) * 3).map(Number); const nv = mb.P.length / 3;
        let polys = [];
        if (g.type === 'IndexedFaceSet') { let cur = []; for (const i of list(f.coordIndex)) { if (i < 0) { polys.push(cur); cur = []; } else cur.push(i); } if (cur.length) polys.push(cur); }
        else if (g.type === 'IndexedTriangleSet') { const ix = list(f.index); for (let i = 0; i + 2 < ix.length; i += 3) polys.push([ix[i], ix[i + 1], ix[i + 2]]); }
        else if (g.type === 'IndexedQuadSet') { const ix = list(f.index); for (let i = 0; i + 3 < ix.length; i += 4) polys.push([ix[i], ix[i + 1], ix[i + 2], ix[i + 3]]); }
        else if (g.type === 'TriangleSet') { for (let i = 0; i + 2 < nv; i += 3) polys.push([i, i + 1, i + 2]); }
        else if (g.type === 'QuadSet') { for (let i = 0; i + 3 < nv; i += 4) polys.push([i, i + 1, i + 2, i + 3]); }
        else { let cur = []; const out = []; for (const i of list(f.index)) { if (i < 0) { out.push(cur); cur = []; } else cur.push(i); } if (cur.length) out.push(cur); for (const s of out) for (let k = 0; k + 2 < s.length; k++) polys.push(k % 2 ? [s[k + 1], s[k], s[k + 2]] : [s[k], s[k + 1], s[k + 2]]); }
        const cn = f.color && f.color.fields.color ? f.color.fields.color : null; const ca = f.color && f.color.type === 'ColorRGBA' ? 4 : 3;
        const perV = f.colorPerVertex !== false; const cix = list(f.colorIndex);
        const colAt = (i) => (cn && i >= 0 && (i + 1) * ca <= cn.length ? [cn[i * ca], cn[i * ca + 1], cn[i * ca + 2], ca === 4 ? cn[i * ca + 3] : 1] : null);
        if (cn && perV && cn.length / ca >= nv) { mb.col = []; for (let i = 0; i < nv; i++) mb.col.push(...colAt(i)); }
        polys.forEach((pl, fi) => {
          let fc = rgba;
          if (cn && !perV) fc = colAt(cix.length ? cix[fi] : fi) || rgba;
          mb.f(pl, fc);
        });
        if (f.ccw === false) { /* faces are clockwise: turn them */ const m2 = { counts: Int32Array.from(mb.counts), idx: Int32Array.from(mb.idx) }; flipFaces(m2.counts, m2.idx); mb.idx = Array.from(m2.idx); }
        break;
      }
      case 'ElevationGrid': {
        const xd = f.xDimension | 0, zd = f.zDimension | 0, h = list(f.height); if (xd < 2 || zd < 2 || h.length < xd * zd) return null; const xs = f.xSpacing ?? 1, zs = f.zSpacing ?? 1;
        mb = new MeshBuilder(name); for (let z = 0; z < zd; z++) for (let x = 0; x < xd; x++) mb.v(x * xs, h[z * xd + x], z * zs);
        for (let z = 0; z + 1 < zd; z++) for (let x = 0; x + 1 < xd; x++) { const a = z * xd + x; mb.f(f.ccw === false ? [a, a + 1, a + xd + 1, a + xd] : [a, a + xd, a + xd + 1, a + 1], rgba); }
        break;
      }
      case 'Extrusion': {
        const sp = list(f.spine).length ? list(f.spine) : [0, 0, 0, 0, 1, 0], cs = list(f.crossSection).length ? list(f.crossSection) : [1, 1, 1, -1, -1, -1, -1, 1, 1, 1];
        const ns = sp.length / 3 | 0, nc = cs.length / 2 | 0; if (ns < 2 || nc < 3) return null;
        const sc = list(f.scale), ori = list(f.orientation); const P3 = (i) => [sp[i * 3], sp[i * 3 + 1], sp[i * 3 + 2]];
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const closed = Math.hypot(...sub(P3(0), P3(ns - 1))) < 1e-9; let Zp = null; mb = new MeshBuilder(name);
        for (let i = 0; i < ns; i++) {
          const prev = i === 0 ? (closed ? P3(ns - 2) : P3(0)) : P3(i - 1), next = i === ns - 1 ? (closed ? P3(1) : P3(ns - 1)) : P3(i + 1);
          let Y = nrm(sub(next, prev)); if (Math.hypot(...Y) === 0 || Number.isNaN(Y[0])) Y = [0, 1, 0];
          let Z = nrm(crs(sub(P3(Math.min(i + 1, ns - 1)), P3(i)), sub(P3(Math.max(i - 1, 0)), P3(i)))); if (!(Math.hypot(...crs(sub(P3(Math.min(i + 1, ns - 1)), P3(i)), sub(P3(Math.max(i - 1, 0)), P3(i)))) > 1e-9)) Z = Zp || (Math.abs(Y[1]) > 0.99 ? [0, 0, 1] : nrm(crs([0, 1, 0], Y)).map((v, k) => (k === 0 ? 0 : v)) && crs(Y, [0, 1, 0]));
          if (Zp && Z[0] * Zp[0] + Z[1] * Zp[1] + Z[2] * Zp[2] < 0) Z = Z.map((v) => -v); Zp = Z = nrm(Z); const X = nrm(crs(Y, Z));
          const sx = sc.length ? sc[(Math.min(i, sc.length / 2 - 1)) * 2] : 1, sz = sc.length ? sc[(Math.min(i, sc.length / 2 - 1)) * 2 + 1] : 1;
          const o = ori.length ? ori.slice(Math.min(i, ori.length / 4 - 1) * 4, Math.min(i, ori.length / 4 - 1) * 4 + 4) : [0, 0, 1, 0]; const R = Rm(o[0], o[1], o[2], o[3]);
          for (let k = 0; k < nc; k++) { let q = [cs[k * 2] * sx, 0, cs[k * 2 + 1] * sz]; q = [q[0] * R[0] + q[1] * R[4] + q[2] * R[8], q[0] * R[1] + q[1] * R[5] + q[2] * R[9], q[0] * R[2] + q[1] * R[6] + q[2] * R[10]]; mb.v(sp[i * 3] + q[0] * Z[0] * 0 + q[0] * X[0] + q[1] * Y[0] + q[2] * Z[0], sp[i * 3 + 1] + q[0] * X[1] + q[1] * Y[1] + q[2] * Z[1], sp[i * 3 + 2] + q[0] * X[2] + q[1] * Y[2] + q[2] * Z[2]); }
        }
        const ccwFlag = f.ccw !== false; const cl = Math.hypot(cs[0] - cs[(nc - 1) * 2], cs[1] - cs[(nc - 1) * 2 + 1]) < 1e-9; const ring = cl ? nc - 1 : nc;
        for (let i = 0; i + 1 < ns; i++) for (let k = 0; k < (cl ? ring : nc - 1); k++) { const a = i * nc + k, b = i * nc + (k + 1) % nc, c = (i + 1) * nc + (k + 1) % nc, d = (i + 1) * nc + k; mb.f(ccwFlag ? [a, d, c, b] : [a, b, c, d], rgba); }
        if (f.beginCap !== false && cl) mb.f(Array.from({ length: ring }, (_, k) => k), rgba); if (f.endCap !== false && cl) mb.f(Array.from({ length: ring }, (_, k) => (ns - 1) * nc + (ring - 1 - k)), rgba);
        break;
      }
      case 'PointSet': { const pts = f.coord && f.coord.fields.point; if (!pts) return null; const cn = f.color && f.color.fields.color; return { points: { P: Float32Array.from(pts), C: cn ? Uint8Array.from(cn.map((v) => Math.round(v * 255))) : null } }; }
      case 'IndexedLineSet': note(S, 'lines are not read'); return null;
      default: note(S, g.type + ' geometry is not read'); return null;
    }
    if (mb && rgba && !mb.fcol) { mb.fcol = []; for (let i = 0; i < mb.counts.length; i++) mb.fcol.push(...rgba); }
    return { mb };
  }
  function visit(nd, M, depth) {
    if (!nd || depth > 64) return;
    const f = nd.fields; const t = nd.type;
    if (t === 'Transform') { const m = mmul(tm(f), M); for (const c of list(f.children)) visit(c, m, depth + 1); return; }
    if (t === 'Group' || t === 'Collision' || t === 'Billboard' || t === 'Anchor' || t === 'Layer' || t === 'StaticGroup' || t === 'Scene') { for (const c of list(f.children)) visit(c, M, depth + 1); return; }
    if (t === 'Switch') { const ch = list(f.children).length ? list(f.children) : list(f.choice); const w = f.whichChoice ?? -1; if (w >= 0 && ch[w]) visit(ch[w], M, depth + 1); return; }
    if (t === 'LOD') { const ch = list(f.children).length ? list(f.children) : list(f.level); if (ch[0]) visit(ch[0], M, depth + 1); return; }
    if (t === 'Inline') { inlines++; return; }
    if (t === 'Shape') {
      const g = f.geometry; if (!g) return;
      const mat = f.appearance && f.appearance.fields && f.appearance.fields.material; const col = mat && mat.fields ? rgbOf(mat.fields.diffuseColor || [0.8, 0.8, 0.8]) : null;
      const r = geometry(g, col, nd.def || g.def || 'Shape ' + (shapes.length + 1)); if (!r) return;
      if (r.points) { shapes.push({ points: r.points, M }); return; }
      const m = r.mb.done(M); if (m) shapes.push({ mesh: sane(m, S) });
    }
  }
  for (const c of tree.children) visit(c, I4(), 0);
  if (inlines) note(S, 'Inline files are not followed', inlines);
  if (tree.protos) note(S, 'PROTO definitions are skipped', tree.protos);
  const meshes = shapes.filter((s) => s.mesh).map((s) => s.mesh).filter(Boolean);
  if (meshes.length > 200) S.meshes.push(mergeMeshes(meshes, fmt + ' scene')); else S.meshes.push(...meshes);
  const pts = shapes.filter((s) => s.points);
  if (pts.length) { let n = 0; for (const s of pts) n += s.points.P.length / 3; const P = new Float32Array(n * 3); let o = 0; const C = pts.every((s) => s.points.C) ? new Uint8Array(n * 3) : null; for (const s of pts) { const A = Float32Array.from(s.points.P); for (let i = 0; i < A.length; i += 3) { const q = xform(s.M, A[i], A[i + 1], A[i + 2]); P.set(q, o * 3); o++; } if (C) C.set(s.points.C, (o - A.length / 3) * 3); } S.points = { P, C, count: n, of: n }; }
}

export async function readVrml(input) {
  let b = u8(input); if (isGzip(b)) b = u8(await inflate(b, 'gzip'));
  const text = asText(b);
  if (!/^#VRML\s+V2\.0/.test(text.slice(0, 40))) {
    if (/^#VRML\s+V1\.0\s+ascii/.test(text.slice(0, 40))) return readVrml1(text);
    if (/^#VRML\s+V1/.test(text.slice(0, 40))) throw bad('VRML', 'this VRML 1 file is not VRML 1.0 ascii, which is the only version 1 form read');
    if (/<X3D\b/.test(text.slice(0, 2000))) return readX3d(b);
    throw bad('VRML', 'it does not start with #VRML V2.0');
  }
  const S = newScene('VRML', 'y', 1); build(parseVrml(text), S, 'VRML');
  // a file of ours says in its second line which unit its numbers are in (write-vrml.js); VRML itself says meters, and so does every file without that line
  const un = /^#[^\n]*\n# unit of the numbers: (millimeter|inch|meter)/.exec(text.slice(0, 200)); if (un) S.unit = { millimeter: 0.001, inch: 0.0254, meter: 1 }[un[1]];
  if (!S.meshes.length && !S.points) throw bad('VRML', 'no geometry was found'); return S;
}
export async function readX3d(input) {
  let b = u8(input); if (isGzip(b)) b = u8(await inflate(b, 'gzip'));
  const S = newScene('X3D', 'y', 1); const doc = parseXml(asText(b));
  const root = doc.kids.find((k) => k.tag === 'X3D'); if (root && root.attrs.profile === undefined && false) note(S, '');
  build(fromXml(doc), S, 'X3D');
  if (!S.meshes.length && !S.points) throw bad('X3D', 'no geometry was found'); return S;
}
