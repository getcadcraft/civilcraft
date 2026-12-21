/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics and import notes of a file-format reader: technical English that names the format's own nodes */
/**
 * read-vrml1.js — VRML 1.0 ascii (.wrl, "#VRML V1.0 ascii"). Version 1 is a state machine, not a tree of shapes: the nodes are walked in
 * file order with a state (matrix, coordinates, materials, binding, vertex order) that Separator saves and restores (TransformSeparator:
 * the matrix only; Group and Switch: nothing). A shape node draws at once with the state as it stands. Read: Separator, TransformSeparator,
 * Group, Switch (whichChild), WWWAnchor, LOD (first child), Translation, Rotation, Scale, Transform, MatrixTransform (row vectors),
 * Coordinate3, IndexedFaceSet (coordIndex, materialIndex), Material (diffuseColor), MaterialBinding, ShapeHints (vertexOrdering),
 * Cube, Sphere, Cylinder, Cone (parts), DEF / USE. Said and not read: WWWInline, Texture2 and texture coordinates, IndexedLineSet,
 * PointSet, Normal and NormalBinding, cameras, lights, info, binary files.
 *   readVrml1(text) → scene   (Y up, metres)
 */
import { newScene, note, MeshBuilder, sane, bad, I4, mmul, Tm, Sm, Rm, mergeMeshes, primitive } from './core.js';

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

// the children of a version 1 node are bare nodes (no field name before them): a name followed by '{' is a node, any other name is a field
function parse(text) {
  const T = tokens(text); let p = 0; const defs = new Map(); let count = 0;
  const isNode = (k) => typeof T[k] === 'string' && (T[k + 1] === '{' || ((T[k] === 'DEF') && T[k + 3] === '{') || T[k] === 'USE');
  function node() {
    if (++count > 200000) throw bad('VRML', 'the file has too many nodes');
    let name = null; if (T[p] === 'DEF') { name = T[p + 1]; p += 2; }
    if (T[p] === 'USE') { const n = defs.get(T[p + 1]); p += 2; return n || { type: 'NULL', fields: {}, kids: [] }; }
    const type = T[p++]; if (T[p] !== '{') throw bad('VRML', 'a node has no body near ' + type);
    p++; const nd = { type, fields: {}, kids: [], def: name }; if (name) defs.set(name, nd);
    while (p < T.length && T[p] !== '}') {
      if (isNode(p)) { nd.kids.push(node()); continue; }
      const fname = T[p++]; if (typeof fname !== 'string') continue;
      nd.fields[fname] = value();
    }
    p++; return nd;
  }
  function value() {
    if (T[p] === '[') { p++; const a = []; while (p < T.length && T[p] !== ']') a.push(T[p++]); p++; return a.map((v) => (v && typeof v === 'object' ? v.s : v)); }
    const run = [];
    if (typeof T[p] === 'string' && /^\(/.test(T[p])) { let s = ''; while (p < T.length) { const t = T[p++]; s += typeof t === 'string' ? t : ''; if (typeof t === 'string' && t.endsWith(')')) break; } return s.replace(/[()\s]/g, ''); }
    while (p < T.length && typeof T[p] === 'number') run.push(T[p++]);
    if (run.length) return run.length === 1 ? run[0] : run;
    const t = T[p++]; return t && typeof t === 'object' ? t.s : t;
  }
  const root = [];
  while (p < T.length) { if (typeof T[p] === 'string' && (isNode(p) || T[p] === 'DEF')) { const n = node(); if (n) root.push(n); } else p++; }
  return root;
}

const FIELD_ARR = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const NOT_READ = { WWWInline: 'WWWInline files are not followed', Texture2: 'textures are not read', Texture2Transform: 'textures are not read', TextureCoordinate2: 'texture coordinates are not read', IndexedLineSet: 'lines are not read', PointSet: 'points are not read', Normal: 'normals are computed, not read', NormalBinding: 'normals are computed, not read', OrthographicCamera: 'cameras are not read', PerspectiveCamera: 'cameras are not read', DirectionalLight: 'lights are not read', PointLight: 'lights are not read', SpotLight: 'lights are not read', FontStyle: 'text is not read', AsciiText: 'text is not read' };

export function readVrml1(text) {
  const S = newScene('VRML 1.0', 'y', 1);
  const roots = parse(text);
  const meshes = []; let steps = 0;
  const local = (f) => {
    const t = FIELD_ARR(f.translation), r = FIELD_ARR(f.rotation), sc = FIELD_ARR(f.scaleFactor), so = FIELD_ARR(f.scaleOrientation), c = FIELD_ARR(f.center);
    const T3 = t.length >= 3 ? t : [0, 0, 0], R = r.length >= 4 ? r : [0, 0, 1, 0], SC = sc.length >= 3 ? sc : [1, 1, 1], SO = so.length >= 4 ? so : [0, 0, 1, 0], C = c.length >= 3 ? c : [0, 0, 0];
    let m = Tm(-C[0], -C[1], -C[2]); m = mmul(m, Rm(SO[0], SO[1], SO[2], -SO[3])); m = mmul(m, Sm(SC[0], SC[1], SC[2])); m = mmul(m, Rm(SO[0], SO[1], SO[2], SO[3]));
    m = mmul(m, Rm(R[0], R[1], R[2], R[3])); m = mmul(m, Tm(C[0], C[1], C[2])); return mmul(m, Tm(T3[0], T3[1], T3[2]));
  };
  const colors = (st) => st.mats;
  function emit(mb, st, name) {
    if (st.mats && st.mats.length && mb.counts.length) { /* faces without their own color take the first */ }
    const m = mb.done(st.M); if (m) meshes.push(sane(m, S));
    void name;
  }
  function shape(nd, st) {
    const f = nd.fields; const mats = colors(st); const first = mats && mats.length ? [mats[0][0], mats[0][1], mats[0][2], 1] : null;
    let mb = null; const nm = nd.def || nd.type + ' ' + (meshes.length + 1);
    if (nd.type === 'Cube') { mb = primitive('box', { size: [f.width ?? 2, f.height ?? 2, f.depth ?? 2] }); mb.name = nm; }
    else if (nd.type === 'Sphere') { mb = primitive('sphere', { radius: f.radius ?? 1 }); mb.name = nm; }
    else if (nd.type === 'Cylinder' || nd.type === 'Cone') {
      const cone = nd.type === 'Cone'; const r = (cone ? f.bottomRadius : f.radius) ?? 1, h = (f.height ?? 2) / 2, parts = String(f.parts ?? 'ALL');
      const all = /ALL/.test(parts), sides = all || /SIDES/.test(parts), top = !cone && (all || /TOP/.test(parts)), bottom = all || /BOTTOM/.test(parts);
      mb = new MeshBuilder(nm); const seg = 24, lo = [], hi = [];
      for (let j = 0; j < seg; j++) { const ph = 2 * Math.PI * j / seg; lo.push(mb.v(r * Math.cos(ph), -h, -r * Math.sin(ph))); if (!cone) hi.push(mb.v(r * Math.cos(ph), h, -r * Math.sin(ph))); }
      const apex = cone ? mb.v(0, h, 0) : -1;
      if (sides) for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; if (cone) mb.f([lo[k], apex, lo[j]]); else mb.f([lo[j], lo[k], hi[k], hi[j]]); }
      if (bottom) mb.f([...lo].reverse()); if (top) mb.f(hi);
    }
    else if (nd.type === 'IndexedFaceSet') {
      const pts = st.coords; if (!pts || pts.length < 3) return;
      const ci = FIELD_ARR(f.coordIndex), mi = FIELD_ARR(f.materialIndex); const polys = []; let cur = [];
      for (const i of ci) { if (i < 0) { if (cur.length) polys.push(cur); cur = []; } else cur.push(i); } if (cur.length) polys.push(cur);
      const nv = Math.floor(pts.length / 3), remap = new Map(); mb = new MeshBuilder(nm); const bind = st.binding;
      const colAt = (k) => (mats && mats.length ? mats[Math.min(Math.max(k | 0, 0), mats.length - 1)] : null);
      const vcol = new Map(); let streamPos = 0; const fcs = [];
      polys.forEach((pl, fi) => {
        const ids = []; let ok = true;
        for (const i of pl) { if (!(i >= 0 && i < nv)) { ok = false; break; } if (!remap.has(i)) remap.set(i, mb.v(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2])); ids.push(remap.get(i)); }
        let c = null;
        if (bind === 'PER_FACE') c = colAt(fi); else if (bind === 'PER_FACE_INDEXED') c = colAt(mi.length ? mi[Math.min(fi, mi.length - 1)] : fi);
        else if (bind === 'PER_VERTEX') pl.forEach((i) => { const cc = colAt(i); if (cc) vcol.set(remap.get(i), cc); });
        else if (bind === 'PER_VERTEX_INDEXED') pl.forEach((i, k) => { const cc = colAt(mi.length ? mi[Math.min(streamPos + k, mi.length - 1)] : i); if (cc) vcol.set(remap.get(i), cc); });
        streamPos += pl.length + 1;
        if (!ok) { fcs.push(null); return; }
        if (st.cw) ids.reverse();
        mb.f(ids, c ? [c[0], c[1], c[2], 1] : first); fcs.push(c);
      });
      if (vcol.size) { mb.col = []; for (let v = 0; v < mb.P.length / 3; v++) { const c = vcol.get(v) || (mats && mats[0]) || [0.8, 0.8, 0.8]; mb.col.push(c[0], c[1], c[2], 1); } mb.fcol = null; }
    }
    if (!mb) return;
    if (mb.counts.length && !mb.fcol && first && !mb.col) { mb.fcol = []; for (let i = 0; i < mb.counts.length; i++) mb.fcol.push(...first); }
    emit(mb, st, nm);
  }
  function walk(nd, st, depth) {
    if (!nd || depth > 64 || ++steps > 200000) return;
    const f = nd.fields, t = nd.type;
    switch (t) {
      case 'Separator': { const s2 = { ...st }; for (const c of nd.kids) walk(c, s2, depth + 1); return; }
      case 'TransformSeparator': { const s2 = { ...st }; for (const c of nd.kids) walk(c, s2, depth + 1); st.mats = s2.mats; st.coords = s2.coords; st.binding = s2.binding; st.cw = s2.cw; return; }
      case 'Group': case 'WWWAnchor': for (const c of nd.kids) walk(c, st, depth + 1); return;
      case 'Switch': { const w = f.whichChild ?? -1; if (w === -3 || w === -2) { for (const c of nd.kids) walk(c, st, depth + 1); } else if (w >= 0 && nd.kids[w]) walk(nd.kids[w], st, depth + 1); return; }
      case 'LOD': if (nd.kids[0]) walk(nd.kids[0], st, depth + 1); return;
      case 'Translation': case 'Rotation': case 'Scale': case 'Transform': {
        const o = t === 'Scale' ? { scaleFactor: f.scaleFactor } : t === 'Translation' ? { translation: f.translation } : t === 'Rotation' ? { rotation: f.rotation } : f;
        st.M = mmul(local(o), st.M); return;
      }
      case 'MatrixTransform': { const m = FIELD_ARR(f.matrix); if (m.length >= 16) st.M = mmul(m.slice(0, 16), st.M); return; }
      case 'Coordinate3': st.coords = FIELD_ARR(f.point).filter((v) => typeof v === 'number'); return;
      case 'Material': { const d = FIELD_ARR(f.diffuseColor).filter((v) => typeof v === 'number'); if (d.length >= 3) { st.mats = []; for (let i = 0; i + 2 < d.length; i += 3) st.mats.push([d[i], d[i + 1], d[i + 2]]); } else if (!st.mats) st.mats = [[0.8, 0.8, 0.8]]; return; }
      case 'MaterialBinding': st.binding = String(f.value ?? 'DEFAULT'); return;
      case 'ShapeHints': st.cw = String(f.vertexOrdering ?? '') === 'CLOCKWISE'; return;
      case 'Cube': case 'Sphere': case 'Cylinder': case 'Cone': case 'IndexedFaceSet': shape(nd, st); return;
      default: if (NOT_READ[t]) note(S, NOT_READ[t]); return;
    }
  }
  const st = { M: I4(), coords: null, mats: null, binding: 'DEFAULT', cw: false };
  for (const n of roots) walk(n, st, 0);
  if (meshes.length > 200) S.meshes.push(mergeMeshes(meshes, 'VRML 1.0 scene')); else S.meshes.push(...meshes);
  if (!S.meshes.length) throw bad('VRML', 'no geometry was found');
  return S;
}
