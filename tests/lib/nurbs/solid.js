/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * solid.js — cc-nurbs (0.9 DC.54, session `nurbs-09`): SOLIDS bounded by NURBS faces, and Booleans on them. DOM-free; the mesh Boolean
 * engine is handed in (manifold-3d, Apache-2.0, which ModelCraft and PartCraft already load), never imported here.
 *
 * A solid is a group of the patch set's surfaces (each with its trim, trim.js) that together close a volume: `doc.solids` =
 * [{ id, name, faces: [surface item ids] }] (optional key: a patch set without solids is written exactly as before, and an older
 * reader that does not know the key opens the same file with the faces as plain surfaces). The faces keep their exact B-spline
 * patches; what a Boolean changes is their TRIMS (and which faces are kept): every face of the result is one of the inputs' exact
 * surfaces, cut by new loops in its own (u, v) plane along the intersection.
 *
 * Method (written from the plain definitions; no kernel's code read):
 *   1. sew: each face is tessellated within the chord tolerance (trim.tessellate); boundary vertices of different faces closer than
 *      the weld distance are joined, and a boundary vertex lying on another face's open edge splits that edge (no T-junctions), until
 *      every edge has exactly two triangles. Faces are turned to one consistent orientation (outward, by the sign of the volume).
 *      What stays open is COUNTED and refused in words, never patched over: `nurbs.err.solid_open` with the edges and the gap.
 *   2. boolean: the two closed meshes, each corner carrying its face and its (u, v), go to the mesh engine (union, subtract,
 *      intersect). Every result corner is put back on its own exact surface (closest point from its carried (u, v)); the distance
 *      it had to move is the MEASURED deviation of the result. The triangles of each face are chained into loops in that face's
 *      (u, v) plane (seams stay loop edges), and each kept region becomes a trimmed copy of the face's surface.
 *   3. check: the result faces are sewn again from their exact surfaces and new trims; the report says whether they close and how
 *      far their volume is from the engine's.
 *
 *   TOL = 0.05 mm (chord tolerance by default)
 *   sew(faces [{ surface, trim }], { tol, weld, gap }) → { positions, tris: Uint32Array (3 per triangle), triFace, cornerUV,
 *       closed, openEdges, nonManifold, orientable, flipped [per face], maxGap, volume, area, triangles, tol }
 *   solids(doc) · solid(doc, id) · solidOf(doc, faceId) · facesOf(doc, id) → [items]
 *   addSolid(doc, faceIds, { name, tol }) → { doc, id, report }   refuses faces that do not close (nurbs.err.solid_open)
 *   removeSolid(doc, id, { faces }) → doc                         the group only, or with its faces
 *   box(doc, { corner, size }) · cylinder(doc, { base, axis, radius, height, tol }) · sphere(doc, { center, radius })
 *       → { doc, id, report }  NURBS-bounded primitives (box: 6 planar patches; cylinder: a rational side + two trimmed caps;
 *       sphere: one rational revolved patch with poles and a seam)
 *   mesh(doc, id, { tol }) → { positions: Float64Array, indices: Uint32Array, report }   the closed, outward mesh (a host's bake)
 *   addFaces(doc, [{ surface, trim, name }], name, tol) → addSolid's result for new faces (blend.js's fillet tool and thickened solids)
 *   0.12 KRN.1 phase 1 (session krn-phase1): EXACT solids. box / cylinder / cone / sphere carry their exact topology (brep.js: faces,
 *       loops, edges as lines / circles / ellipses, vertices) as the optional key `brep` of their solid; boolean() takes the EXACT path
 *       (exact.js: closed-form curves, classification against the exact surfaces, no triangles) when both solids carry it and every
 *       pair of faces has a closed form, and its result carries exact topology again; else the mesh path below, unchanged.
 *       report.method = 'exact' | 'mesh'; for mesh, report.why = a code: 'forced' (opts.method = 'mesh'), 'no_topology' (a solid
 *       made by addSolid / addFaces, read from an older file, or a mesh-path result), 'surface_other' (a free-form face),
 *       'stale_topology' (a face edited since), 'pair_cylinder_cylinder' / 'pair_cylinder_sphere' / 'pair_cylinder_cone' /
 *       'pair_cone_sphere' / 'pair_cone_cone' (not coaxial or parallel), 'conic_open' (a plane cutting a cone in a parabola,
 *       hyperbola or lines), 'conic_pair' (two ellipses in one plane), 'apex', 'tangent', 'sliver', 'degenerate', 'topology',
 *       'seam' / 'pole' / 'face_shape' / 'detail' (the result is exact but a face cannot be laid out in one NURBS patch),
 *       'display_open' (the result's polygon trims do not sew into a closed display mesh at this tolerance).
 *       M may be null when the exact path is taken; without M a refused Boolean fails nurbs.err.bool_engine with vars.why.
 *       On the exact path: report.volume / area / centroid are exact (brep.measure), deviation = residual = 0, plus edges, vertices,
 *       loops, shells, genus; closedAgain / openAgain / volumeAgain are the polygon trims sewn as a display check (opts.verify,
 *       default true: an exact result is only handed over when they close; false: not checked, null — for chains of Booleans).
 *   cone(doc, { base, axis, radius, radius2 (0 = the apex), height, tol }) → { doc, id, report }
 *   exactWhy(doc, id) → null (the solid can take the exact path) | a code     measure(doc, id) → { volume, area, centroid } exact, or null
 *   boolean(M, doc, a, b, op 'union' | 'subtract' | 'intersect', { tol, keep, name, tangent, method, verify }) → { doc, id, report }
 *       tangent = [{ s, with, dir, end }] (0.9 SU.747c): surface `s` meets surface `with` tangentially along its iso-line dir = end; a point on
 *       both is put on that line exactly (the meeting of tangent faces is ill-conditioned). Regions narrower than tol / 2 are left out (`slivers`)
 *       report = { op, tol, deviation (mm: largest move of a result corner onto its surface), faces, triangles, volume, area,
 *       closedAgain, openAgain, volumeAgain }   NurbsError nurbs.err.solid_open | bool_input | bool_empty | bool_trim | bool_detail
 *   cleanSolids(x, items) → solids   (doc.js calls it: untrusted input)
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as K from './construct.js';
import * as T from './trim.js';
import * as V from './vec.js';
import * as AN from './analytic.js';
import * as BR from './brep.js';
import * as EX from './exact.js';
import * as FF from './freeform.js';
import * as SB from './sbool.js';   // 0.12 KRN.1 phase 3: the surface Boolean (free-form faces: marched, fitted edges)
import * as SSI from './ssi.js';   // 0.12 KRN.1 phase 3: free-form faces (measures, the slab primitive)
// (0.12 phase 3c) step.js is NOT imported here any more: it imports this module, and the circle solid → step → doc → solid could not be
// linked by a loader that links modules one at a time (a worker built from blobs). deriveTopology needs step.shellOf: step.js hands
// it in when it loads (useShellOf). tools/nurbs/test-cycles.mjs fails on any new circle.
let shellOf = null;
/** step.js calls this at load with its shellOf (faces sewn and paired into shared edges). */
export function useShellOf(f) { shellOf = f; }

const { fail } = C;
export const TOL = 0.05;
export const MAX_SOLIDS = 1000;
/** An exact result's display mesh lies within the chord tolerance of its faces, so its volume is within area × tol of the exact one;
 *  it is accepted within this many times that (a closed mesh that lost a face or a shell is no display of the solid). */
export const DISPLAY_VOL = 2;
const OPS = ['union', 'subtract', 'intersect'];

// ------------------------------------------------------------------------------------------------ the data

const cleanId = (x) => (typeof x === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(x) ? x : null);
const cleanName = (x) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, '').slice(0, 200) : '');

/** Untrusted `solids`: each a unique id and a list of existing surfaces, no surface in two solids. Bad entries are left out. */
export function cleanSolids(x, items) {
  if (!Array.isArray(x)) return [];
  const surf = new Set(items.filter((i) => i.kind === 'surface').map((i) => i.id));
  const ids = new Set(items.map((i) => i.id)), taken = new Set(), out = [];
  for (const b of x.slice(0, MAX_SOLIDS)) {
    if (!b || typeof b !== 'object') continue;
    const id = cleanId(b.id);
    if (!id || ids.has(id)) continue;
    const faces = Array.isArray(b.faces) ? [...new Set(b.faces.filter((f) => typeof f === 'string' && surf.has(f) && !taken.has(f)))] : [];
    if (!faces.length) continue;
    faces.forEach((f) => taken.add(f)); ids.add(id);
    // 0.12 KRN.1: the exact topology rides on the solid as an optional key; untrusted like the rest (brep.cleanBrep: it must be the
    // topology of exactly these faces, or it is dropped and the solid stays as it was before the key existed)
    const brep = b.brep != null && Array.isArray(b.faces) && faces.length === b.faces.length ? BR.cleanBrep(b.brep, faces.map((f) => items.find((i) => i.id === f))) : null;
    out.push({ id, name: cleanName(b.name), faces, ...(brep ? { brep } : {}) });
  }
  return out;
}

export const solids = (doc) => (Array.isArray(doc.solids) ? doc.solids : []);
export const solid = (doc, id) => solids(doc).find((b) => b.id === id) || null;
export const solidOf = (doc, faceId) => solids(doc).find((b) => b.faces.includes(faceId)) || null;
export function facesOf(doc, id) {
  const b = solid(doc, id);
  if (!b) fail('nurbs.err.no_solid', { id });
  return b.faces.map((f) => doc.items.find((i) => i.id === f)).filter(Boolean);
}
const withSolids = (doc, list) => { const d = { ...doc }; if (list.length) d.solids = list; else delete d.solids; return d; };
function nextSolidId(doc) {
  let n = solids(doc).length + 1;
  const used = new Set([...doc.items.map((i) => i.id), ...solids(doc).map((b) => b.id)]);
  while (used.has('b' + n)) n++;
  return 'b' + n;
}
function nextItemId(doc, used) {
  let n = doc.items.length + 1;
  while (used.has('s' + n)) n++;
  used.add('s' + n);
  return 's' + n;
}

// ------------------------------------------------------------------------------------------------ sewing

/** Union-find over vertex ids. */
function uf(n) {
  const p = new Int32Array(n); for (let i = 0; i < n; i++) p[i] = i;
  const find = (a) => { while (p[a] !== a) { p[a] = p[p[a]]; a = p[a]; } return a; };
  return { find, join: (a, b) => { a = find(a); b = find(b); if (a !== b) p[Math.max(a, b)] = Math.min(a, b); } };
}

function bboxOf(P) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < lo[k]) lo[k] = P[i + k]; if (P[i + k] > hi[k]) hi[k] = P[i + k]; }
  return { lo, hi, size: Math.max(1e-9, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])) };
}

const ekey = (a, b) => a * 4294967296 + b;   // vertex ids stay below 2^32

/**
 * 0.12 KRN.1 phase 2 — the faces' triangles joined BY THE TOPOLOGY instead of by nearness. Every boundary vertex of a face's own
 * tessellation is put on the brep edge it lies along (its parameter on that edge's exact curve), or is a point of the patch's own seam
 * or pole. Each edge then has ONE ordered list of points — its two vertices and every point either of its two faces put on it — and
 * both faces' boundary triangles are split so that they run through exactly that list, at the exact curve's points. Neighbouring
 * faces therefore share every boundary vertex by construction; nothing is welded across faces by distance.
 * Throws analytic.Refuse when a face cannot be mapped (an edge used on both sides of one face); sew() then joins by nearness as before.
 */
function topoJoin(brep, P, tri, tf, tuv, faceTris, size, tol) {
  // gT: how far a boundary step of a face's own triangles may lie from its edge (a chord of the trim polygon: within tol / 4; as sew's gap).
  // mT: points of one edge closer than this are one point. trim.tessellate keeps loop points 1e-6 of the patch's width inside the
  // patch, so the two sides of a patch's own seam come out up to 2e-6 × (a turn's length ≤ π × size) apart: 2e-5 of the size covers
  // it, and never more than a quarter of the tolerance.
  const TAU = 2 * Math.PI, gT = Math.max(2 * tol, 1e-6 * size), mT = Math.min(tol / 4, 2e-5 * size);
  const NP = Array.from(P), nv = P.length / 3, canon = new Int32Array(nv);
  for (let i = 0; i < nv; i++) canon[i] = i;
  const add = (p) => { NP.push(p[0], p[1], p[2]); return NP.length / 3 - 1; };
  const vid = brep.vertices.map(add), ept = brep.edges.map(() => []), where = new Map(), perFace = [];
  faceTris.forEach((list, fi) => {
    const f = brep.faces[fi], ces = [], loopLen = [];
    f.loops.forEach((loop, li) => { loopLen.push(loop.length); loop.forEach((ce, k) => ces.push({ li, k, e: BR.ceEdge(ce), fwd: BR.ceFwd(ce), ed: brep.edges[BR.ceEdge(ce)] })); });
    if (new Set(ces.map((c) => c.e)).size !== ces.length) AN.refuse('seam', { at: 'join' });
    const cnt = new Map();
    for (const t of list) for (let k = 0; k < 3; k++) { const a = tri[t * 3 + k], b = tri[t * 3 + (k + 1) % 3], key = ekey(Math.min(a, b), Math.max(a, b)); cnt.set(key, (cnt.get(key) || 0) + 1); }
    // every boundary step of the face's own triangles lies along one co-edge of the face's loops, and runs the way that co-edge runs
    // (or, for the whole face, against it): the nearest co-edge that runs the right way. The way matters where two edges of one
    // face close in on each other (the tip of a lune between two curves): there the nearer edge may be the wrong one.
    const steps = [], bset = new Set(), free = [], shorts = [];
    for (const t of list) for (let k = 0; k < 3; k++) {
      const a = tri[t * 3 + k], b = tri[t * 3 + (k + 1) % 3];
      if (cnt.get(ekey(Math.min(a, b), Math.max(a, b))) !== 1) continue;
      bset.add(a); bset.add(b);
      const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], d = V.sub(pb, pa), len = V.len(d);
      if (!(len > mT)) { shorts.push({ a, b, pa, pb }); continue; }
      const m = V.lerp(pa, pb, 0.5), cands = [];
      for (let j = 0; j < ces.length; j++) {
        const ed = ces[j].ed, dist = AN.segDist(ed.c, ed.t[0], ed.t[1], m);
        if (dist >= gT) continue;
        const T = AN.cderiv(ed.c, Math.max(ed.t[0], Math.min(ed.t[1], AN.inRange(ed.c, AN.cparam(ed.c, m), ed.t[0], ed.t[1], 1e-9) ?? ed.t[0]))), cos = V.dot(T, d) / (V.len(T) * len) * (ces[j].fwd ? 1 : -1);
        if (Math.abs(cos) > 0.5) cands.push({ j, dist, way: cos > 0 ? 1 : -1 });
      }
      if (cands.length) steps.push({ a, b, pa, pb, cands: cands.sort((x, y) => x.dist - y.dist) });
    }
    let vote = 0;
    for (const st of steps) if (st.cands.length === 1 || st.cands[1].dist > 4 * st.cands[0].dist + mT) vote += st.cands[0].way;
    const way = vote >= 0 ? 1 : -1;
    const put = (v, p, c) => {
      if (where.has(v)) return;
      const ed = c.ed;
      let t = AN.cparam(ed.c, p);
      if (AN.period(ed.c)) t += TAU * Math.ceil((ed.t[0] - t) / TAU);
      if (t > ed.t[1]) t = t - ed.t[1] < ed.t[0] + (AN.period(ed.c) || Infinity) - t ? ed.t[1] : ed.t[0];
      if (t < ed.t[0]) t = ed.t[0];
      where.set(v, { c, t });
      ept[c.e].push({ t, v });
    };
    for (const st of steps) { const c = st.cands.find((x) => x.way === way); if (!c) continue; put(st.a, st.pa, ces[c.j]); put(st.b, st.pb, ces[c.j]); }
    // 0.12 phase 3: a boundary point between two steps shorter than mT (grid lines of a patch whose knots lie closer together than
    // that) was put on no edge by the steps above: it is on the edge its neighbour across the short step is on
    for (let moved = shorts.length > 0; moved;) { moved = false; for (const st of shorts) { const wa = where.get(st.a), wb = where.get(st.b); if (wa && !wb) { put(st.b, st.pb, wa.c); moved = true; } else if (wb && !wa) { put(st.a, st.pa, wb.c); moved = true; } } }
    for (const v of bset) if (!where.has(v)) free.push(v);
    // the patch's own seam and poles: the two sides are the same points (this face's alone)
    const cell = mT * 4, grid = new Map();
    for (const v of free) {
      const ix = Math.floor(P[v * 3] / cell), iy = Math.floor(P[v * 3 + 1] / cell), iz = Math.floor(P[v * 3 + 2] / cell);
      let hit = -1;
      for (let dx = -1; dx <= 1 && hit < 0; dx++) for (let dy = -1; dy <= 1 && hit < 0; dy++) for (let dz = -1; dz <= 1 && hit < 0; dz++) {
        for (const w of grid.get((ix + dx) + ',' + (iy + dy) + ',' + (iz + dz)) || []) if (Math.hypot(P[v * 3] - P[w * 3], P[v * 3 + 1] - P[w * 3 + 1], P[v * 3 + 2] - P[w * 3 + 2]) <= mT) { hit = w; break; }
      }
      if (hit >= 0) canon[v] = hit; else { const k = ix + ',' + iy + ',' + iz; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(v); }
    }
    perFace.push({ ces, loopLen, cnt });
  });
  // one ordered list of points per edge
  const elist = brep.edges.map((ed, e) => {
    const sc = AN.cscale(ed.c), out = [{ t: ed.t[0], id: vid[ed.v[0]] }], end = vid[ed.v[1]];
    for (const x of ept[e].sort((a, b) => a.t - b.t)) {
      const last = out[out.length - 1];
      if ((ed.t[1] - x.t) * sc <= mT) { canon[x.v] = end; continue; }
      if ((x.t - last.t) * sc <= mT) { canon[x.v] = last.id; continue; }
      const id = add(AN.cpoint(ed.c, x.t));
      out.push({ t: x.t, id }); canon[x.v] = id;
    }
    out.push({ t: ed.t[1], id: end });
    return out;
  });
  const T3 = [], TF = [], TUV = [];
  faceTris.forEach((list, fi) => {
    const { ces, loopLen, cnt } = perFace[fi];
    // each loop's points in loop order: s = (co-edge number in the loop) + (share of the way along it)
    const targets = loopLen.map(() => []);
    for (const c of ces) {
      const span = c.ed.t[1] - c.ed.t[0], L = elist[c.e];
      for (let i = 0; i < L.length; i++) { const fr = c.fwd ? (L[i].t - c.ed.t[0]) / span : (c.ed.t[1] - L[i].t) / span; if (fr < 1 - 1e-15) targets[c.li].push({ s: c.k + fr, id: L[i].id }); }
    }
    const sOf = (v) => { const w = where.get(v); if (!w) return null; const span = w.c.ed.t[1] - w.c.ed.t[0]; return { li: w.c.li, s: w.c.k + (w.c.fwd ? (w.t - w.c.ed.t[0]) / span : (w.c.ed.t[1] - w.t) / span) }; };
    /** The points to put between a and b (a boundary step of this face), in order from a: [{ id, lam }]. */
    const between = (a, b) => {
      const A = sOf(a), Bq = sOf(b);
      if (!A || !Bq || A.li !== Bq.li) return [];
      const m = loopLen[A.li];
      let d = Bq.s - A.s; d -= m * Math.round(d / m);
      const sg = d >= 0 ? 1 : -1, len = Math.abs(d), out = [];
      if (!(len > 0)) return out;
      for (const x of targets[A.li]) {
        let off = (x.s - A.s) * sg; off -= m * Math.floor(off / m);
        if (off > 1e-13 && off < len - 1e-13 && x.id !== canon[a] && x.id !== canon[b]) out.push({ id: x.id, lam: off / len });
      }
      return out.sort((x, y) => x.lam - y.lam);
    };
    const emit = (ids, uvs) => { if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) return; T3.push(ids[0], ids[1], ids[2]); TF.push(fi); TUV.push(uvs[0][0], uvs[0][1], uvs[1][0], uvs[1][1], uvs[2][0], uvs[2][1]); };
    /** A triangle with the points to put on each of its sides: fanned from the corner opposite the first side that has any. */
    const split = (ids, uvs, ins) => {
      const k = ins.findIndex((x) => x && x.length);
      if (k < 0) { emit(ids, uvs); return; }
      const i0 = k, i1 = (k + 1) % 3, i2 = (k + 2) % 3;
      const chain = [{ id: ids[i0], uv: uvs[i0] }, ...ins[k].map((q) => ({ id: q.id, uv: [uvs[i0][0] + (uvs[i1][0] - uvs[i0][0]) * q.lam, uvs[i0][1] + (uvs[i1][1] - uvs[i0][1]) * q.lam] })), { id: ids[i1], uv: uvs[i1] }];
      for (let j = 0; j + 1 < chain.length; j++) {
        // the fan's first triangle keeps the side (corner i2 → i0), its last the side (i1 → i2)
        split([chain[j].id, chain[j + 1].id, ids[i2]], [chain[j].uv, chain[j + 1].uv, uvs[i2]], [null, j + 2 === chain.length ? ins[i1] : null, j === 0 ? ins[i2] : null]);
      }
    };
    for (const t of list) {
      const raw = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]], uvs = [0, 1, 2].map((j) => [tuv[t * 6 + j * 2], tuv[t * 6 + j * 2 + 1]]);
      const ins = [0, 1, 2].map((k) => { const a = raw[k], b = raw[(k + 1) % 3]; return cnt.get(ekey(Math.min(a, b), Math.max(a, b))) === 1 ? between(a, b) : null; });
      split(raw.map((v) => canon[v]), uvs, ins);
    }
  });
  // Two faces that both keep a chord between two points of their common edge as an INNER edge (each with a sliver of its own triangles
  // between that chord and the edge's points: a point the other face put on the edge, a polygon step a grid line cut) meet along the
  // chord twice over. The slivers go (each face's triangles between the chord and the edge, all of whose corners are points of the
  // edge); the two faces then share the chord itself. The area given up lies between a chord and the edge it spans: within tol.
  // 0.12 phase 3: a triangle two of whose corners became one point (two points of an edge closer than mT: a polygon vertex beside
  // the grid line that cuts it, on a patch with many knots) has no area and would leave its two long sides lying on each other: it goes
  { let w = 0; const n0 = TF.length; for (let t = 0; t < n0; t++) { const a = T3[t * 3], b = T3[t * 3 + 1], c = T3[t * 3 + 2]; if (a === b || b === c || a === c) continue; if (w !== t) { T3[w * 3] = a; T3[w * 3 + 1] = b; T3[w * 3 + 2] = c; TF[w] = TF[t]; for (let k = 0; k < 6; k++) TUV[w * 6 + k] = TUV[t * 6 + k]; } w++; } T3.length = w * 3; TF.length = w; TUV.length = w * 6; }
  const onEdge = new Map();   // point → [{ e, t }]
  elist.forEach((L, e) => { for (const x of L) { let l = onEdge.get(x.id); if (!l) onEdge.set(x.id, l = []); l.push({ e, t: x.t }); } });
  const uses = new Map(), nt = TF.length, dead = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T3[t * 3 + k], b = T3[t * 3 + (k + 1) % 3], key = ekey(Math.min(a, b), Math.max(a, b)); let l = uses.get(key); if (!l) uses.set(key, l = []); l.push(t); }
  let cut = 0;
  for (const [key, l] of uses) {
    if (l.length !== 4) continue;
    const fs = [...new Set(l.map((t) => TF[t]))];
    if (fs.length !== 2 || l.filter((t) => TF[t] === fs[0]).length !== 2) continue;
    // the stretch of one edge the chord spans (the shortest, when a closed edge's vertex gives two)
    const pa = onEdge.get(Math.floor(key / 4294967296)), pb = onEdge.get(key % 4294967296);
    let run = null;
    if (pa && pb) for (const x of pa) for (const y of pb) if (x.e === y.e && x.t !== y.t && (!run || Math.abs(x.t - y.t) < run.hi - run.lo)) run = { e: x.e, lo: Math.min(x.t, y.t), hi: Math.max(x.t, y.t) };
    if (!run) continue;
    const inRun = (v) => (onEdge.get(v) || []).some((x) => x.e === run.e && x.t >= run.lo && x.t <= run.hi);
    const allOn = (t) => inRun(T3[t * 3]) && inRun(T3[t * 3 + 1]) && inRun(T3[t * 3 + 2]);
    const ears = fs.map((f) => {
      const start = l.find((t) => TF[t] === f && allOn(t) && !dead[t]);
      if (start === undefined) return null;
      const ear = [start], seen = new Set(ear);
      for (let i = 0; i < ear.length && ear.length <= 256; i++) for (let k = 0; k < 3; k++) {
        const a = T3[ear[i] * 3 + k], b = T3[ear[i] * 3 + (k + 1) % 3], k2 = ekey(Math.min(a, b), Math.max(a, b));
        if (k2 === key) continue;
        for (const o of uses.get(k2)) if (TF[o] === f && !seen.has(o)) { if (!allOn(o)) return null; seen.add(o); ear.push(o); }
      }
      return ear.length <= 256 ? ear : null;
    });
    if (ears[0] && ears[1]) { for (const ear of ears) for (const t of ear) dead[t] = 1; cut++; }
  }
  if (!cut) return { P: NP, T3, TF, TUV, slivers: 0 };
  const o3 = [], oF = [], oUV = [];
  for (let t = 0; t < nt; t++) { if (dead[t]) continue; o3.push(T3[t * 3], T3[t * 3 + 1], T3[t * 3 + 2]); oF.push(TF[t]); for (let k = 0; k < 6; k++) oUV.push(TUV[t * 6 + k]); }
  return { P: NP, T3: o3, TF: oF, TUV: oUV, slivers: cut };
}

/**
 * Sew faces into one closed, consistently oriented triangle mesh (or say exactly what stays open).
 * Vertex ids in the result are positions shared by every face that meets there; each triangle keeps its face and its corners' (u, v).
 */
export function sew(faces, { tol = TOL, weld = null, gap = null, brep = null } = {}) {
  if (!Array.isArray(faces) || !faces.length) fail('nurbs.err.solid_none');
  // 0.12 KRN.1 phase 2: with the solid's exact topology the faces are joined by it (topoJoin); when that cannot be done, or does not
  // close, by nearness as before. The result says which: joined = 'topology' | 'nearness'.
  if (brep && brep.faces.length === faces.length) {
    const byTopo = sewNow(faces, { tol, weld, gap, brep });
    if (byTopo && byTopo.closed) return byTopo;
  }
  return sewNow(faces, { tol, weld, gap, brep: null });
}
function sewNow(faces, { tol, weld, gap, brep }) {
  let P = [];
  const tri = [], tf = [], tuv = [];   // per input vertex: position; per triangle: 3 vertex ids, face, 6 uv numbers
  const faceTris = [];
  faces.forEach((f, fi) => {
    const t = T.tessellate(f.surface, f.trim || null, { tol });
    const base = P.length / 3;
    for (let i = 0; i < t.positions.length; i++) P.push(t.positions[i]);
    const mine = [];
    for (let i = 0; i < t.indices.length; i += 3) {
      const a = t.indices[i], b = t.indices[i + 1], c = t.indices[i + 2];
      mine.push(tri.length / 3);
      tri.push(base + a, base + b, base + c); tf.push(fi);
      tuv.push(t.uvs[a * 2], t.uvs[a * 2 + 1], t.uvs[b * 2], t.uvs[b * 2 + 1], t.uvs[c * 2], t.uvs[c * 2 + 1]);
    }
    faceTris.push(mine);
  });
  const nv = P.length / 3;
  const box = bboxOf(P);
  const wTol = weld ?? Math.max(tol * 0.25, 1e-7 * box.size);
  const gTol = gap ?? Math.max(tol * 2, 1e-6 * box.size);
  const dist = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  let maxGap = 0;
  let T3 = [], TF = [], TUV = [];
  if (brep) {
    let J;
    try { J = topoJoin(brep, P, tri, tf, tuv, faceTris, box.size, tol); } catch (e) { if (e instanceof AN.Refuse) return null; throw e; }
    P = J.P; T3 = J.T3; TF = J.TF; TUV = J.TUV;
  } else {
  // boundary vertices of each face (edges one triangle of that face uses), and which pairs are joined by a face edge
  const isB = new Uint8Array(nv), faceEdge = new Set();
  faceTris.forEach((list) => {
    const cnt = new Map();
    for (const t of list) for (let k = 0; k < 3; k++) {
      const a = tri[t * 3 + k], b = tri[t * 3 + (k + 1) % 3], key = ekey(Math.min(a, b), Math.max(a, b));
      cnt.set(key, (cnt.get(key) || 0) + 1);
    }
    for (const [key, n] of cnt) if (n === 1) { const a = Math.floor(key / 4294967296), b = key % 4294967296; isB[a] = 1; isB[b] = 1; faceEdge.add(key); }
  });
  // 1. weld boundary vertices (a hash grid of the weld distance)
  const U = uf(nv), cell = Math.max(wTol, 1e-12), grid = new Map();
  const gk = (x, y, z) => x + ',' + y + ',' + z;
  for (let v = 0; v < nv; v++) {
    if (!isB[v]) continue;
    const ix = Math.floor(P[v * 3] / cell), iy = Math.floor(P[v * 3 + 1] / cell), iz = Math.floor(P[v * 3 + 2] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const l = grid.get(gk(ix + dx, iy + dy, iz + dz));
      if (!l) continue;
      for (const w of l) {
        const d = dist(v, w);
        if (d > wTol) continue;
        // two ends of one face edge are never joined, unless they are one point (a pole, a collapsed edge)
        if (d > 1e-9 * box.size && faceEdge.has(ekey(Math.min(v, w), Math.max(v, w)))) continue;
        U.join(v, w); if (d > maxGap) maxGap = d;
      }
    }
    const k = gk(ix, iy, iz);
    let l = grid.get(k); if (!l) grid.set(k, l = []);
    l.push(v);
  }
  // canonical ids, drop triangles that lost an edge
  for (let t = 0; t < tf.length; t++) {
    const a = U.find(tri[t * 3]), b = U.find(tri[t * 3 + 1]), c = U.find(tri[t * 3 + 2]);
    if (a === b || b === c || a === c) continue;
    T3.push(a, b, c); TF.push(tf[t]); for (let k = 0; k < 6; k++) TUV.push(tuv[t * 6 + k]);
  }

  // 2. split open edges at boundary vertices of other faces lying on them (T-junctions), a few passes
  const openEdges = () => {
    const cnt = new Map();
    for (let t = 0; t < TF.length; t++) for (let k = 0; k < 3; k++) {
      const a = T3[t * 3 + k], b = T3[t * 3 + (k + 1) % 3], key = ekey(Math.min(a, b), Math.max(a, b));
      const e = cnt.get(key); if (e) e.n++; else cnt.set(key, { n: 1, t, k });
    }
    return cnt;
  };
  for (let pass = 0; pass < 6; pass++) {
    const cnt = openEdges(), open = [], bverts = new Set();
    for (const e of cnt.values()) if (e.n === 1) { open.push(e); bverts.add(T3[e.t * 3 + e.k]); bverts.add(T3[e.t * 3 + (e.k + 1) % 3]); }
    if (!open.length) break;
    // edges hashed by the cells they pass through (cell h), vertices looked up in their own cell
    const h = Math.max(gTol * 4, box.size / 512), eg = new Map();
    const ck = (p) => gk(Math.floor(p[0] / h), Math.floor(p[1] / h), Math.floor(p[2] / h));
    open.forEach((e, i) => {
      const a = T3[e.t * 3 + e.k], b = T3[e.t * 3 + (e.k + 1) % 3];
      const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]];
      const n = Math.min(100000, Math.ceil(V.dist(pa, pb) / h) + 1), seen = new Set();
      for (let s = 0; s <= n; s++) {
        const q = V.lerp(pa, pb, s / n);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          const k = gk(Math.floor(q[0] / h) + dx, Math.floor(q[1] / h) + dy, Math.floor(q[2] / h) + dz);
          if (seen.has(k)) continue; seen.add(k);
          let l = eg.get(k); if (!l) eg.set(k, l = []); l.push(i);
        }
      }
    });
    const ins = new Map();   // open index → [{ v, s }]
    for (const v of bverts) {
      const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
      for (const i of eg.get(ck(p)) || []) {
        const e = open[i], a = T3[e.t * 3 + e.k], b = T3[e.t * 3 + (e.k + 1) % 3];
        if (v === a || v === b) continue;
        const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], d = V.sub([P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], pa), L2 = V.dot(d, d);
        if (!(L2 > 0)) continue;
        const s = V.dot(V.sub(p, pa), d) / L2;
        if (s <= 0 || s >= 1) continue;
        const off = V.dist(p, V.add(pa, V.mul(d, s)));
        if (off > gTol || Math.sqrt(L2) * Math.min(s, 1 - s) <= wTol) continue;
        let l = ins.get(i); if (!l) ins.set(i, l = []);
        if (!l.some((x) => x.v === v)) l.push({ v, s, off });
      }
    }
    if (!ins.size) break;
    const split = new Set(), nT = [], nF = [], nUV = [];
    const byTri = new Map();
    for (const [i, l] of ins) { const e = open[i]; if (!byTri.has(e.t)) byTri.set(e.t, { k: e.k, l }); }   // one edge per triangle per pass
    for (let t = 0; t < TF.length; t++) {
      const job = byTri.get(t);
      if (!job) { nT.push(T3[t * 3], T3[t * 3 + 1], T3[t * 3 + 2]); nF.push(TF[t]); for (let k = 0; k < 6; k++) nUV.push(TUV[t * 6 + k]); continue; }
      split.add(t);
      const k = job.k, ids = [0, 1, 2].map((j) => T3[t * 3 + (k + j) % 3]), uv = [0, 1, 2].map((j) => [TUV[t * 6 + ((k + j) % 3) * 2], TUV[t * 6 + ((k + j) % 3) * 2 + 1]]);
      const pts = job.l.sort((x, y) => x.s - y.s);
      for (const q of pts) if (q.off > maxGap) maxGap = q.off;
      const chain = [{ v: ids[0], uv: uv[0] }, ...pts.map((q) => ({ v: q.v, uv: [uv[0][0] + (uv[1][0] - uv[0][0]) * q.s, uv[0][1] + (uv[1][1] - uv[0][1]) * q.s] })), { v: ids[1], uv: uv[1] }];
      for (let j = 0; j + 1 < chain.length; j++) {
        nT.push(chain[j].v, chain[j + 1].v, ids[2]); nF.push(TF[t]);
        nUV.push(...chain[j].uv, ...chain[j + 1].uv, ...uv[2]);
      }
    }
    T3 = nT; TF = nF; TUV = nUV;
  }

  // 2b. (0.12 KRN.1) two triangles on the same three points — both faces of a shared boundary cut the same sliver off it, one each:
  // together they enclose nothing, and their third edge would be used four times. Both go (in pairs; a closed mesh without such
  // a pair is untouched).
  {
    const first = new Map(), dead = new Set();
    for (let t = 0; t < TF.length; t++) {
      const v = [T3[t * 3], T3[t * 3 + 1], T3[t * 3 + 2]].sort((x, y) => x - y), key = v[0] + ':' + v[1] + ':' + v[2], o = first.get(key);
      if (o !== undefined && TF[o] !== TF[t]) { dead.add(o); dead.add(t); first.delete(key); } else if (o === undefined) first.set(key, t);
    }
    if (dead.size) {
      const nT = [], nF = [], nUV = [];
      for (let t = 0; t < TF.length; t++) { if (dead.has(t)) continue; nT.push(T3[t * 3], T3[t * 3 + 1], T3[t * 3 + 2]); nF.push(TF[t]); for (let k = 0; k < 6; k++) nUV.push(TUV[t * 6 + k]); }
      T3 = nT; TF = nF; TUV = nUV;
    }
  }

  }
  // 3. closed? orientable? (faces turned as wholes so every shared edge is used once each way)
  const nt = TF.length, cnt = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const a = T3[t * 3 + k], b = T3[t * 3 + (k + 1) % 3], key = ekey(Math.min(a, b), Math.max(a, b));
    let e = cnt.get(key); if (!e) cnt.set(key, e = []);
    e.push({ t, fwd: a < b });
  }
  let open = 0, nonManifold = 0;
  const nf = faces.length, adj = Array.from({ length: nf }, () => []);
  for (const e of cnt.values()) {
    if (e.length === 1) { open++; continue; }
    if (e.length > 2) { nonManifold++; continue; }
    const [x, y] = e;
    adj[TF[x.t]].push({ g: TF[y.t], same: x.fwd === y.fwd });
    adj[TF[y.t]].push({ g: TF[x.t], same: x.fwd === y.fwd });
  }
  const flip = new Int8Array(nf).fill(-1);
  let orientable = true;
  if (brep) {
    // 0.12 KRN.1 phase 2: with the topology each face knows which way is out (its record's normal and the face's `out`), so every
    // shell is turned the right way on its own: a void's shell faces into the void and takes its volume off (by adjacency alone, two
    // shells that do not touch could come out either way round)
    const acc = new Float64Array(nf);
    for (let t = 0; t < nt; t++) {
      const f = TF[t], p = [0, 1, 2].map((j) => { const i = T3[t * 3 + j]; return [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; }), g = V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0]));
      const rec = brep.surfaces[brep.faces[f].s];
      const n = rec.kind === 'nurbs' ? S.normal(faces[f].surface, (TUV[t * 6] + TUV[t * 6 + 2] + TUV[t * 6 + 4]) / 3, (TUV[t * 6 + 1] + TUV[t * 6 + 3] + TUV[t * 6 + 5]) / 3) : AN.normalAt(rec, V.mul(V.add(V.add(p[0], p[1]), p[2]), 1 / 3));
      const d = V.dot(g, n) * brep.faces[f].out;
      if (Number.isFinite(d)) acc[f] += d;
    }
    for (let f = 0; f < nf; f++) flip[f] = acc[f] < 0 ? 1 : 0;
    for (const e of cnt.values()) if (e.length === 2 && (e[0].fwd !== (flip[TF[e[0].t]] === 1)) === (e[1].fwd !== (flip[TF[e[1].t]] === 1))) orientable = false;
  } else for (let f0 = 0; f0 < nf; f0++) {
    if (flip[f0] >= 0) continue;
    flip[f0] = 0;
    const q = [f0];
    while (q.length) {
      const f = q.pop();
      for (const { g, same } of adj[f]) {
        const want = same ? 1 - flip[f] : flip[f];
        if (flip[g] < 0) { flip[g] = want; q.push(g); } else if (flip[g] !== want) orientable = false;
      }
    }
  }
  const out = new Uint32Array(nt * 3), uvOut = new Float64Array(nt * 6);
  const put = (t, rev) => {
    const o = rev ? [0, 2, 1] : [0, 1, 2];
    for (let j = 0; j < 3; j++) { out[t * 3 + j] = T3[t * 3 + o[j]]; uvOut[t * 6 + j * 2] = TUV[t * 6 + o[j] * 2]; uvOut[t * 6 + j * 2 + 1] = TUV[t * 6 + o[j] * 2 + 1]; }
  };
  for (let t = 0; t < nt; t++) put(t, flip[TF[t]] === 1);
  const c = [(box.lo[0] + box.hi[0]) / 2, (box.lo[1] + box.hi[1]) / 2, (box.lo[2] + box.hi[2]) / 2];
  const vol = () => {
    let v = 0;
    for (let t = 0; t < nt; t++) {
      const p = [0, 1, 2].map((j) => { const i = out[t * 3 + j]; return [P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]]; });
      v += V.dot(p[0], V.cross(p[1], p[2])) / 6;
    }
    return v;
  };
  let volume = vol();
  if (volume < 0 && !brep) { for (let f = 0; f < nf; f++) flip[f] = flip[f] === 1 ? 0 : 1; for (let t = 0; t < nt; t++) put(t, flip[TF[t]] === 1); volume = -volume; }
  let area = 0;
  for (let t = 0; t < nt; t++) {
    const p = [0, 1, 2].map((j) => { const i = out[t * 3 + j]; return [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; });
    area += V.len(V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0]))) / 2;
  }
  return {
    positions: Float64Array.from(P), tris: out, triFace: Uint32Array.from(TF), cornerUV: uvOut, flipped: [...flip].map((x) => x === 1),
    closed: open === 0 && nonManifold === 0 && orientable, openEdges: open, nonManifold, orientable, maxGap, volume, area, triangles: nt, tol, weld: wTol, gap: gTol, joined: brep ? 'topology' : 'nearness',
  };
}

const sewReport = (sw) => ({ joined: sw.joined, closed: sw.closed, openEdges: sw.openEdges, nonManifold: sw.nonManifold, orientable: sw.orientable, maxGap: sw.maxGap, volume: sw.volume, area: sw.area, triangles: sw.triangles, tol: sw.tol });
const round = (x, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
function mustClose(sw, name) {
  if (!sw.closed) fail('nurbs.err.solid_open', { name: name || '', edges: sw.openEdges + sw.nonManifold + (sw.orientable ? 0 : 1), gap: round(sw.gap), tol: sw.tol });
}

// ------------------------------------------------------------------------------------------------ solids in a patch set

export function addSolid(doc, faceIds, { name = '', tol = TOL, weld = null, gap = null, topology = true } = {}) {
  const ids = [...new Set(faceIds)];
  if (!ids.length) fail('nurbs.err.solid_none');
  const items = ids.map((id) => { const it = doc.items.find((i) => i.id === id); if (!it || it.kind !== 'surface') fail('nurbs.err.no_item', { id }); return it; });
  for (const id of ids) { const b = solidOf(doc, id); if (b) fail('nurbs.err.solid_taken', { id, solid: b.name || b.id }); }
  const sw = sew(items, { tol, weld, gap });
  mustClose(sw, name);
  const id = nextSolidId(doc), d = withSolids(doc, [...solids(doc), { id, name: cleanName(name), faces: ids }]);
  // 0.12 KRN.1 phase 2: the solid's topology is found from its faces (exact edges between analytic faces, fitted ones elsewhere)
  const t = topology ? deriveTopology(d, id, { tol }) : null;
  return { doc: t ? t.doc : d, id, report: { ...sewReport(sw), ...(t ? { topology: t.report } : {}) } };
}

export function removeSolid(doc, id, { faces = false } = {}) {
  const b = solid(doc, id);
  if (!b) fail('nurbs.err.no_solid', { id });
  let d = withSolids(doc, solids(doc).filter((x) => x.id !== id));
  if (faces) { const drop = new Set(b.faces); d = { ...d, items: d.items.filter((i) => !drop.has(i.id)), links: d.links.filter((l) => !drop.has(l.a) && !drop.has(l.b)) }; }
  return d;
}

/** Surfaces into the doc (fresh ids), then one solid of them (blend.js builds its fillet tools and thickened solids with it). */
export function addFaces(doc, list, name, tol, { topology = false, weld = null, gap = null } = {}) {
  const used = new Set([...doc.items.map((i) => i.id), ...solids(doc).map((b) => b.id)]);
  const items = list.map(({ surface, trim, name: n, aka }) => {
    const it = { id: nextItemId(doc, used), name: cleanName(n || name), kind: 'surface', surface: S.cleanSurface(surface) };
    const tr = trim ? T.cleanTrim(trim, it.surface) : null;
    if (tr) it.trim = tr;
    if (Array.isArray(aka) && aka.length) { const a = akaOf(it.name, [{ name: '', aka: aka.map(cleanName) }]); if (a.length) it.aka = a; }   // 0.12 phase 3c: the other names it answers to
    return it;
  });
  const d = { ...doc, items: [...doc.items, ...items] };
  return addSolid(d, items.map((i) => i.id), { name, tol, topology, weld, gap });
}

/** 0.12 KRN.1: a primitive carries its exact topology (brep.js) from the moment it is made; report.exact says whether it does. */
function withTopology(r, make) {
  const its = facesOf(r.doc, r.id), br = make(its.map((i) => i.surface));
  if (!br || !BR.check(br).ok) return { ...r, report: { ...r.report, exact: false } };
  const brep = BR.withSig(br, its);
  return { doc: withSolids(r.doc, solids(r.doc).map((b) => (b.id === r.id ? { ...b, brep } : b))), id: r.id, report: { ...r.report, exact: true } };
}

export function box(doc, { corner = [0, 0, 0], size = [100, 100, 100], name = '' } = {}) {
  const [x, y, z] = corner, [a, b, c] = size;
  if (![a, b, c].every((v) => Number.isFinite(v) && v > 0) || !corner.every(Number.isFinite)) fail('nurbs.err.solid_size');
  const p = (i, j, k) => [x + a * i, y + b * j, z + c * k];
  const quad = (q) => ({ surface: K.planarPatch(q) });
  const faces = [
    quad([p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)]), quad([p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)]),
    quad([p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)]), quad([p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)]),
    quad([p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)]), quad([p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]),
  ];
  return withTopology(addFaces(doc, faces, name, TOL), (surfs) => BR.boxBrep(surfs, faces.map((f) => [f.surface.cvs[0][0], f.surface.cvs[1][0], f.surface.cvs[1][1], f.surface.cvs[0][1]]), p(0.5, 0.5, 0.5)));
}

export function cylinder(doc, { base = [0, 0, 0], axis = [0, 0, 1], radius = 20, height = 50, tol = TOL, name = '' } = {}) {
  if (!(radius > 0) || !(height > 0) || !base.every(Number.isFinite)) fail('nurbs.err.solid_size');
  const n = V.norm(axis);
  if (!(V.len(n) > 0.5)) fail('nurbs.err.axis');
  const ring = C.circle(base, n, radius);
  const side = K.extrude(ring, V.mul(n, height)).surface;
  // caps: a square planar patch round the circle, trimmed by the circle (a polygon fine enough to stay within tol / 4 of it)
  const ux = V.norm(V.perp(n)), uy = V.cross(n, ux);
  const segs = Math.min(T.MAX_LOOP_POINTS, Math.max(32, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - tol / 4 / radius)))));
  const cap = (o) => {
    const q = (i, j) => V.add(o, V.add(V.mul(ux, radius * i), V.mul(uy, radius * j)));
    const s = K.planarPatch([q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)]);
    return { surface: s, trim: T.addLoop(s, null, T.circleLoop(s, 0.5, 0.5, 0.5 - 1e-9, segs)) };
  };
  return withTopology(addFaces(doc, [{ surface: side }, cap(base), cap(V.add(base, V.mul(n, height)))], name, tol), (surfs) => BR.cylinderBrep(surfs, base, n, radius, height));
}

/** 0.12 KRN.1: a cone or a frustum (radius at the base, radius2 at the top; 0 = the apex): a revolved line + trimmed caps, as the cylinder. */
export function cone(doc, { base = [0, 0, 0], axis = [0, 0, 1], radius = 20, radius2 = 0, height = 50, tol = TOL, name = '' } = {}) {
  if (!(radius >= 0) || !(radius2 >= 0) || !(height > 0) || !(Math.abs(radius - radius2) > 1e-9 * height) || !base.every(Number.isFinite)) fail('nurbs.err.solid_size');
  const n = V.norm(axis);
  if (!(V.len(n) > 0.5)) fail('nurbs.err.axis');
  const ux = V.norm(V.perp(n)), uy = V.cross(n, ux), top = V.add(base, V.mul(n, height));
  const side = K.revolve(C.line(V.add(base, V.mul(ux, radius)), V.add(top, V.mul(ux, radius2))), base, n, 2 * Math.PI).surface;
  const cap = (o, r) => {
    const segs = Math.min(T.MAX_LOOP_POINTS, Math.max(32, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - tol / 4 / r)))));
    const q = (i, j) => V.add(o, V.add(V.mul(ux, r * i), V.mul(uy, r * j))), s = K.planarPatch([q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)]);
    return { surface: s, trim: T.addLoop(s, null, T.circleLoop(s, 0.5, 0.5, 0.5 - 1e-9, segs)) };
  };
  const ends = [{ c: base, r: radius }, { c: top, r: radius2 }].filter((e) => e.r > 0);
  return withTopology(addFaces(doc, [{ surface: side }, ...ends.map((e) => cap(e.c, e.r))], name, tol), (surfs) => BR.coneBrep(surfs, ends));
}

export function sphere(doc, { center = [0, 0, 0], radius = 25, tol = TOL, name = '' } = {}) {
  if (!(radius > 0) || !center.every(Number.isFinite)) fail('nurbs.err.solid_size');
  // a half circle in the x-z plane from the south pole to the north pole, turned once round z
  const prof = C.arc(center, [1, 0, 0], [0, 0, 1], radius, -Math.PI / 2, Math.PI / 2);
  const s = K.revolve(prof, center, [0, 0, 1], 2 * Math.PI).surface;
  return withTopology(addFaces(doc, [{ surface: s }], name, tol), (surfs) => BR.sphereBrep(surfs[0]));
}

/** 0.12 KRN.1 phase 2: a ring torus (a circle of radius `minor` turned round the axis at distance `major`): one rational patch that
 *  closes on itself both ways; its topology is one face with no edge (genus 1). */
export function torus(doc, { center = [0, 0, 0], axis = [0, 0, 1], major = 30, minor = 10, tol = TOL, name = '' } = {}) {
  if (!(minor > 0) || !(major > minor) || !center.every(Number.isFinite)) fail('nurbs.err.solid_size');
  const n = V.norm(axis);
  if (!(V.len(n) > 0.5)) fail('nurbs.err.axis');
  const ux = V.norm(V.perp(n)), prof = C.arc(V.add(center, V.mul(ux, major)), ux, n, minor, -Math.PI, Math.PI);
  return withTopology(addFaces(doc, [{ surface: K.revolve(prof, center, n, 2 * Math.PI).surface }], name, tol), (surfs) => BR.torusBrep(surfs[0]));
}

export function mesh(doc, id, { tol = TOL } = {}) {
  const b = solid(doc, id);
  if (!b) fail('nurbs.err.no_solid', { id });
  const sw = sew(facesOf(doc, id), { tol, brep: topologyOf(doc, id) });
  mustClose(sw, b.name || b.id);
  // compact: only the vertices the triangles use
  const map = new Map(), pos = [];
  const idx = new Uint32Array(sw.tris.length);
  for (let i = 0; i < sw.tris.length; i++) {
    const v = sw.tris[i];
    let m = map.get(v);
    if (m === undefined) { m = pos.length / 3; map.set(v, m); pos.push(sw.positions[v * 3], sw.positions[v * 3 + 1], sw.positions[v * 3 + 2]); }
    idx[i] = m;
  }
  // triFace (0.12 phase 3c): the face of each triangle, as its place in the solid's face list (facesOf, the rows of a face table)
  return { positions: Float64Array.from(pos), indices: idx, triFace: Int32Array.from(sw.triFace), report: sewReport(sw) };
}

// ------------------------------------------------------------------------------------------------ Booleans

/** A sewn solid as the engine's mesh: numProp 5 (x, y, z near the common middle, u, v); one property vertex per position, face
 *  and (u, v); the merge lists say which property vertices are one point; faceID = the face's number across both inputs. */
function engineMesh(M, sw, faceBase, mid) {
  const keyOf = new Map(), props = [], first = new Map(), mFrom = [], mTo = [];
  const tv = new Uint32Array(sw.tris.length), fid = new Uint32Array(sw.triangles);
  for (let t = 0; t < sw.triangles; t++) {
    const f = sw.triFace[t];
    fid[t] = faceBase + f;
    for (let j = 0; j < 3; j++) {
      const v = sw.tris[t * 3 + j], u = sw.cornerUV[t * 6 + j * 2], w = sw.cornerUV[t * 6 + j * 2 + 1];
      const k = v + '|' + f + '|' + u + '|' + w;
      let pv = keyOf.get(k);
      if (pv === undefined) {
        pv = props.length / 5; keyOf.set(k, pv);
        props.push(sw.positions[v * 3] - mid[0], sw.positions[v * 3 + 1] - mid[1], sw.positions[v * 3 + 2] - mid[2], u, w);
        const f0 = first.get(v);
        if (f0 === undefined) first.set(v, pv); else { mFrom.push(pv); mTo.push(f0); }
      }
      tv[t * 3 + j] = pv;
    }
  }
  return new M.Mesh({ numProp: 5, vertProperties: Float32Array.from(props), triVerts: tv, mergeFromVert: Uint32Array.from(mFrom), mergeToVert: Uint32Array.from(mTo), faceID: fid });
}

const shoelace = (L) => { let a = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function inPoly(L, x, y) {
  let inside = false;
  for (let i = 0, j = L.length - 1; i < L.length; j = i++) {
    const a = L[i], b = L[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** Fewer loop points: straight runs (in (u, v)) merged; then, while too many, the points whose removal moves the loop least on the
 *  surface (3-D distance under tol / 4) go first. */
function simplify(s, L, tol) {
  // MW.1137: points of a loop closer to the one before than a quarter of the tolerance are one point (where a fillet's wall meets its touch line the
  // engine puts several there; they made spikes that the display re-sew counted as doubled edges when the radius changes along the touch line)
  {
    const out = [], near = (p, q) => V.dist(S.point(s, p[0], p[1]), S.point(s, q[0], q[1])) <= tol / 4;
    for (const p of L) if (!out.length || !near(p, out[out.length - 1])) out.push(p);
    while (out.length > 3 && near(out[0], out[out.length - 1])) out.pop();
    if (out.length >= 3) L = out;
  }
  let R = L.filter((p, i) => {
    const a = L[(i + L.length - 1) % L.length], b = L[(i + 1) % L.length];
    const cr = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
    return Math.abs(cr) > 1e-14;
  });
  if (R.length < 3) R = L;
  let guard = 0;
  while (R.length > T.MAX_LOOP_POINTS && guard++ < 64) {
    const keep = R.filter((p, i) => {
      if (i % 2 === 0) return true;
      const a = R[i - 1], b = R[(i + 1) % R.length];
      const m = S.point(s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      return V.dist(m, S.point(s, p[0], p[1])) > tol / 4;
    });
    if (keep.length === R.length) break;
    R = keep;
  }
  if (R.length > T.MAX_LOOP_POINTS) fail('nurbs.err.bool_detail', { max: T.MAX_LOOP_POINTS });
  return R;
}

/** Why a solid cannot take the exact path (a code), or null when it can: it carries exact topology that still matches its faces. */
/**
 * 0.12 KRN.1 phase 3: the free-form primitive — the solid between a patch and its copy moved by `vector`. Six faces: the patch,
 * its copy, and the patch's four boundary curves pushed along the vector. It carries its topology from the moment it is made
 * (freeform.slabBrep): the patch's own iso-curves as exact B-spline edges, four lines. report.exact: the topology holds.
 */
export function slab(doc, { surface, vector = [0, 0, -10], tol = TOL, name = '' } = {}) {
  const s = S.cleanSurface(surface);
  if (!Array.isArray(vector) || vector.length !== 3 || !vector.every(Number.isFinite) || !(V.len(vector) > 1e-9 * S.size(s))) fail('nurbs.err.solid_size');
  const sl = FF.slabBrep(s, vector), r = addFaces(doc, sl.surfaces.map((x) => ({ surface: x })), name, tol);
  return withTopology(r, () => sl.brep);
}
/**
 * 0.12 KRN.1 phase 3: volume, area and centroid of ANY solid that carries topology (free-form faces and fitted edges included):
 * { volume, area, centroid, faceArea, method: 'exact' | 'surface' | 'approximate', fitted, dev } — 'exact' when no edge is a fitted
 * curve (analytic faces: brep.measure's closed forms; free-form faces with exact edges: quadrature of the patches' own polynomials
 * to rounding); 'surface' when some edge is fitted and every fitted edge is within freeform.SURFACE_TOL (1e-6 mm) of both of its
 * surfaces, measured (dev = the largest); 'approximate' when a fitted edge is further off (one through sewn points: the numbers
 * are then no better than the sewing's tolerance). null: no topology.
 */
export function measureAny(doc, id) {
  const m = measure(doc, id);
  if (m) return { ...m, method: 'exact', fitted: 0, dev: 0 };
  const br = topologyOf(doc, id);
  if (!br) return null;
  try { return FF.measure(br, facesOf(doc, id)); } catch (e) { if (e instanceof AN.Refuse) return null; throw e; }
}

export function exactWhy(doc, id) {
  const b = solid(doc, id);
  if (!b) return 'no_solid';
  const its = facesOf(doc, id);
  if (!b.brep) return its.some((i) => AN.recognise(i.surface).kind === 'other') ? 'surface_other' : 'no_topology';
  if (!Array.isArray(b.brep.sig) || its.length !== b.brep.faces.length || its.some((it, k) => BR.sigOf(it) !== b.brep.sig[k])) return 'stale_topology';
  return BR.notAnalytic(b.brep);   // 0.12 phase 2: topology with a free-form face ('surface_other') or a fitted edge ('edge_fitted') is no exact solid
}
/** The solid's topology when it still is the topology of its faces (exact or with fitted edges), else null. */
export function topologyOf(doc, id) {
  const b = solid(doc, id);
  if (!b || !b.brep || !Array.isArray(b.brep.sig)) return null;
  const its = facesOf(doc, id);
  return its.length === b.brep.faces.length && its.every((it, k) => BR.sigOf(it) === b.brep.sig[k]) ? b.brep : null;
}
/**
 * 0.12 KRN.1 phase 2: topology for a solid that has none (made from faces, by the mesh path, read from a file): the faces are sewn,
 * their bounds paired into shared edges (step.shellOf) and the edges given their exact curves where both faces are analytic
 * (brep.fromShell). → { doc, report: { ok, why?, edges, exact, fitted } }; a solid whose faces do not pair up edge for edge stays as
 * it was (why: 'open' | 'unpaired' | 'unmatched' | 'orientation' | 'uses' | 'topology' | a nurbs.err code).
 */
export function deriveTopology(doc, id, { tol = TOL } = {}) {
  const b = solid(doc, id);
  if (!b) fail('nurbs.err.no_solid', { id });
  const its = facesOf(doc, id);
  let sh, r = null;
  if (!shellOf) return { doc, report: { ok: false, why: 'no_step' } };   // step.js was never loaded (index.js always loads it)
  try { sh = shellOf(its, { tol }); } catch (e) { return { doc, report: { ok: false, why: e && e.code ? e.code : 'error' } }; }
  if (!sh || sh.fail) return { doc, report: { ok: false, why: sh ? sh.fail : 'error' } };
  let size = 0;
  for (const it of its) size = Math.max(size, S.size(it.surface));
  try { r = BR.fromShell(sh, 1e-9 * size, Math.max(tol, 1e-6 * size)); } catch (e) { if (!(e instanceof AN.Refuse) && !(e && e.code)) throw e; }
  if (!r) return { doc, report: { ok: false, why: 'topology' } };
  const brep = { ...BR.withSig(r.brep, its), tol };
  return { doc: withSolids(doc, solids(doc).map((x) => (x.id === id ? { ...x, brep } : x))), report: { ok: true, edges: brep.edges.length, exact: r.exact, fitted: r.fitted } };
}
/** Exact volume, area and centroid of a solid that carries exact topology (brep.measure), or null. */
export function measure(doc, id) {
  if (exactWhy(doc, id)) return null;
  try { return BR.measure(solid(doc, id).brep); } catch (e) { if (e instanceof AN.Refuse) return null; throw e; }
}

/**
 * 0.12 KRN.1 phase 3c: the solid moved by a rigid motion, or mirrored. M = a 4 × 4 matrix, 16 numbers row by row (vec.xform; the last
 * row is not read) whose 3 × 3 part is orthonormal: determinant +1 = a rigid motion, −1 = a reflection. EXACT: the control points
 * and the analytic records are mapped, nothing is fitted again, names and `aka` stay.
 *   rigid: every face's control points, every record's point and directions, every vertex; trims (u, v) and edge parameters stay.
 *   reflection: analytic solids only (every face a plane, cylinder, cone, sphere or torus, every edge a line, circle or ellipse).
 *     Each frame is mirrored and kept right-handed (x′ = Rx, y′ = −Ry: then x′ × y′ = R(x × y), the mirrored normal), every loop
 *     runs the other way, and the faces are laid out again from the mirrored records (brep.toFaces).
 * → { doc, id } (the solid keeps its id and its faces their ids). NurbsError nurbs.err.transform (vars.why: 'matrix' | 'mirror').
 */
export function transform(doc, id, M, { tol = TOL } = {}) {
  const b = solid(doc, id);
  if (!b) fail('nurbs.err.no_solid', { id });
  if (!Array.isArray(M) || M.length !== 16 || !M.every((x) => typeof x === 'number' && Number.isFinite(x))) fail('nurbs.err.transform', { why: 'matrix' });
  const R = [[M[0], M[1], M[2]], [M[4], M[5], M[6]], [M[8], M[9], M[10]]];
  for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) if (Math.abs(V.dot(R[i], R[j]) - (i === j ? 1 : 0)) > 1e-12) fail('nurbs.err.transform', { why: 'matrix' });
  const mirror = V.dot(R[0], V.cross(R[1], R[2])) < 0;
  const P = (p) => V.xform(M, p), D = (d) => V.xform(M, d, 0), Dm = (d) => (mirror ? V.mul(D(d), -1) : D(d));
  const its = facesOf(doc, id), br = topologyOf(doc, id);
  const rec = (r) => (r.kind === 'nurbs' ? r : r.kind === 'plane' ? { ...r, o: P(r.o), x: D(r.x), y: Dm(r.y), n: D(r.n) } : { ...r, o: P(r.o), x: D(r.x), y: Dm(r.y), z: D(r.z) });
  const curve = (c) => {
    if (c.kind === 'line') return { kind: 'line', p: P(c.p), d: D(c.d) };
    if (c.kind === 'circle' || c.kind === 'ellipse') return { ...c, c: P(c.c), x: D(c.x), y: D(c.y) };
    if (c.kind === 'ssi') return AN.ssiCurve({ a: rec(c.a), b: rec(c.b), sg: c.sg, mode: c.mode, ...(c.mode === 'loop' ? { m: c.m, d: c.d } : {}), ...(c.mode === 'open' ? { lo: c.lo, hi: c.hi } : {}) });
    const cv = { ...c.curve, cvs: c.curve.cvs.map(P) }, out = AN.bsplineCurve(cv, c.dev || 0);
    if (c.fitted === false) { out.fitted = false; out.dev = 0; }
    return out;
  };
  let brep = null, items;
  if (mirror) {
    if (!br || br.surfaces.some((r) => r.kind === 'nurbs') || br.edges.some((e) => !['line', 'circle', 'ellipse'].includes(e.c.kind))) fail('nurbs.err.transform', { why: 'mirror' });
    const moved = { v: 1, surfaces: br.surfaces.map(rec), vertices: br.vertices.map(P), edges: br.edges.map((e) => ({ c: curve(e.c), t: e.t.slice(), v: e.v.slice() })),
      faces: br.faces.map((f) => ({ s: f.s, out: f.out, loops: f.loops.map((L) => L.slice().reverse().map((ce) => -ce)) })) };
    const laid = BR.toFaces(moved, { tol: br.tol || tol });
    items = its.map((it, k) => { const n = { ...it, surface: laid.items[k].surface }; if (laid.items[k].trim) n.trim = laid.items[k].trim; else delete n.trim; return n; });
    brep = { ...BR.withSig(laid.brep, items), tol: br.tol || tol };
  } else {
    items = its.map((it) => ({ ...it, surface: { ...it.surface, cvs: it.surface.cvs.map((row) => row.map(P)) } }));
    if (br) brep = { ...BR.withSig({ v: 1, surfaces: br.surfaces.map(rec), vertices: br.vertices.map(P), edges: br.edges.map((e) => ({ c: curve(e.c), t: e.t.slice(), v: e.v.slice() })), faces: br.faces.map((f) => ({ s: f.s, out: f.out, loops: f.loops.map((L) => L.slice()) })) }, items), ...(br.tol ? { tol: br.tol } : {}) };
  }
  const by = new Map(items.map((it) => [it.id, it]));
  const d = { ...doc, items: doc.items.map((it) => by.get(it.id) || it) };
  return { doc: withSolids(d, solids(doc).map((x) => { if (x.id !== id) return x; const n = { ...x }; if (brep) n.brep = brep; else delete n.brep; return n; })), id };
}

/** The other names a face answers to: the names (and earlier `aka`) of the faces it is made of, less its own, each once. */
export const MAX_AKA = 64;
function akaOf(name, sources) {
  const out = [];
  for (const it of sources) { if (!it) continue; for (const n of [it.name, ...(Array.isArray(it.aka) ? it.aka : [])]) if (n && n !== name && !out.includes(n) && out.length < MAX_AKA) out.push(n); }
  return out;
}

/** The exact path of boolean() (exact.js): → { result } or { why } (a code: this Boolean goes to the mesh path). */
function exactBoolean(doc, A, B, op, { tol, keep, name, verify }) {
  const why = exactWhy(doc, A.id) || exactWhy(doc, B.id);
  if (why) return { why };
  const src = [facesOf(doc, A.id), facesOf(doc, B.id)];
  let res, laid;
  try {
    res = EX.boolean(A.brep, B.brep, op);
    if (res.empty) fail('nurbs.err.bool_empty', { op });
    // a face of an input that the Boolean left as it was keeps its patch and its polygon trim (made at this tolerance or not at all)
    const reuse = new Map();
    res.same.forEach((yes, k) => { const it = yes && tol === (res.from[k].solid ? B : A).brep.tol ? src[res.from[k].solid][res.from[k].face] : null; if (it) reuse.set(k, { surface: it.surface, trim: it.trim || null }); });
    laid = BR.toFaces(res.brep, { tol, reuse });
  } catch (e) { if (e instanceof AN.Refuse) return { why: e.why }; throw e; }
  const used = new Set([...doc.items.map((i) => i.id), ...solids(doc).map((x) => x.id)]);
  const newItems = laid.items.map((f, k) => {
    const from = res.from[k], it = { id: nextItemId(doc, used), name: (from && src[from.solid][from.face] && src[from.solid][from.face].name) || '', kind: 'surface', surface: f.surface };
    if (f.trim) it.trim = f.trim;
    // a face that merged with others answers to their names too (0.12 phase 3c): `aka`, after its own name, in the order absorbed
    const aka = akaOf(it.name, [from, ...((res.also && res.also[k]) || [])].map((g) => g && src[g.solid][g.face]));
    if (aka.length) it.aka = aka;
    return it;
  });
  const brep = { ...BR.withSig(laid.brep, newItems), tol }, m = BR.measure(brep), chk = BR.check(brep);
  // the display check, as on the mesh path: the result's polygon trims (sampled from the shared exact edges) sewn into one closed mesh.
  // sew() still joins faces by nearness, not by the topology; where that fails (a grid point of one face within the gap tolerance
  // of another face's edge, beside a vertex where three faces meet at a shallow angle) a host could not draw or bake the solid, so
  // the Boolean is refused to the mesh path (`display_open`) rather than handed over exact but unshowable. verify: false skips it.
  let again = null;
  if (verify) { try { again = sew(newItems, { tol, brep }); } catch { again = null; } if (!again || !again.closed || Math.abs(again.volume - m.volume) > DISPLAY_VOL * m.area * tol) return { why: 'display_open' }; }
  let d = doc;
  if (!keep) d = removeSolid(removeSolid(d, A.id, { faces: true }), B.id, { faces: true });
  const sid = (() => { let n = solids(d).length + 1; while (used.has('b' + n)) n++; return 'b' + n; })();
  d = withSolids({ ...d, items: [...d.items, ...newItems] }, [...solids(d), { id: sid, name: cleanName(name || A.name || ''), faces: newItems.map((i) => i.id), brep }]);
  const bb = BR.bboxOf(brep);
  return { result: { doc: d, id: sid, report: {
    op, tol, method: 'exact', deviation: 0, residual: 0, meeting: 0, faces: newItems.length, triangles: again ? again.triangles : 0, volume: m.volume, area: m.area, centroid: m.centroid,
    slivers: 0, tangentFixed: 0, closedAgain: verify ? !!(again && again.closed) : null, openAgain: again ? again.openEdges + again.nonManifold : null, volumeAgain: again ? again.volume : null,
    size: bb.size, edges: chk.E, vertices: chk.V, loops: chk.L, shells: chk.shells, genus: chk.genus,
  } } };
}

/**
 * 0.12 KRN.1 phase 3: the surface path of boolean() (sbool.js) — both solids carry topology and at least one face is free-form
 * (or the caller asks for it by name). Faces exact, new edges marched: closed forms where both faces are analytic, else fitted
 * B-splines with their measured distance from both surfaces. → { result } or { why }.
 *   report.method: 'exact' when the result has no fitted edge, else 'surface' with edgeTol (asked), edgeDev (measured: the largest
 *   distance of any fitted edge of the result from its two surfaces), fittedEdges, pointTol (ssi.POINT_TOL).
 */
function surfaceBoolean(doc, A, B, op, { tol, keep, name, verify, edgeTol, exactWhy: ew }) {
  const ta = topologyOf(doc, A.id), tb = topologyOf(doc, B.id);
  if (!ta || !tb) return { why: 'no_topology' };
  const src = [facesOf(doc, A.id), facesOf(doc, B.id)];
  let res, m;
  try {
    res = SB.boolean({ brep: ta, items: src[0] }, { brep: tb, items: src[1] }, op, { tol, edgeTol: edgeTol || SSI.EDGE_TOL });
    if (res.empty) fail('nurbs.err.bool_empty', { op });
  } catch (e) { if (e instanceof AN.Refuse) return { why: e.why, vars: e.vars }; throw e; }
  const used = new Set([...doc.items.map((i) => i.id), ...solids(doc).map((x) => x.id)]);
  const newItems = res.items.map((f, k) => {
    const from = res.from[k], it = { id: nextItemId(doc, used), name: (from && src[from.solid][from.face] && src[from.solid][from.face].name) || '', kind: 'surface', surface: f.surface };
    if (f.trim) it.trim = f.trim;
    return it;
  });
  const brep = { ...BR.withSig(res.brep, newItems), tol }, chk = BR.check(brep);
  try { m = FF.measure(brep, newItems); } catch (e) { if (e instanceof AN.Refuse) return { why: e.why, vars: e.vars }; throw e; }
  // an input edge that was fitted through sewn points (not marched) is still in the result, further from its faces than a 'surface'
  // result may be (measured): this Boolean is the mesh path's, as before
  if (m.method === 'approximate') return { why: 'edge_sewn', vars: { dev: m.dev } };
  let again = null;
  if (verify) { try { again = sew(newItems, { tol, brep }); } catch { again = null; } if (!again || !again.closed || Math.abs(again.volume - m.volume) > DISPLAY_VOL * m.area * tol) return { why: 'display_open' }; }
  let d = doc;
  if (!keep) d = removeSolid(removeSolid(d, A.id, { faces: true }), B.id, { faces: true });
  const sid = (() => { let n = solids(d).length + 1; while (used.has('b' + n)) n++; return 'b' + n; })();
  d = withSolids({ ...d, items: [...d.items, ...newItems] }, [...solids(d), { id: sid, name: cleanName(name || A.name || ''), faces: newItems.map((i) => i.id), brep }]);
  const bb = BR.bboxOf(brep);
  return { result: { doc: d, id: sid, report: {
    op, tol, method: m.method, path: 'surface', exactWhy: ew, deviation: 0, residual: 0, meeting: 0, faces: newItems.length, triangles: again ? again.triangles : 0, volume: m.volume, area: m.area, centroid: m.centroid,
    edgeTol: edgeTol || SSI.EDGE_TOL, edgeDev: Math.max(m.dev, res.stats.dev), fittedEdges: m.fitted, pointTol: SSI.POINT_TOL, stats: res.stats,
    slivers: 0, tangentFixed: 0, closedAgain: verify ? !!(again && again.closed) : null, openAgain: again ? again.openEdges + again.nonManifold : null, volumeAgain: again ? again.volume : null,
    size: bb.size, edges: chk.E, vertices: chk.V, loops: chk.L, shells: chk.shells, genus: chk.genus,
  } } };
}
/** The exact path's refusals that the surface path takes over by itself: a free-form face, or an edge that is a fitted curve. */
export const SURFACE_WHY = ['surface_other', 'edge_fitted'];

export function boolean(M, doc, a, b, op, { tol = TOL, keep = false, name = '', tangent = [], method = null, verify = true, topology = true, edgeTol = null } = {}) {
  if (!OPS.includes(op)) fail('nurbs.err.bool_op');
  if (a === b) fail('nurbs.err.bool_same');
  const A = solid(doc, a), B = solid(doc, b);
  if (!A) fail('nurbs.err.no_solid', { id: a });
  if (!B) fail('nurbs.err.no_solid', { id: b });
  // 0.12 KRN.1: the exact path when both solids carry exact topology and every pair of faces has a closed form; else the mesh path
  // below, unchanged, and the report says which and why (never an inexact result called exact)
  let why = 'forced', surfaceWhy = null;
  if (method !== 'mesh') {
    const x = method === 'surface' ? { why: 'forced_surface' } : exactBoolean(doc, A, B, op, { tol, keep, name, verify });
    if (x.result) return x.result;
    why = x.why;
    // 0.12 phase 3: a free-form face (or a fitted edge) is the surface path's; any other refusal goes there only when asked by name
    if (SURFACE_WHY.includes(why) || method === 'surface') {
      const y = surfaceBoolean(doc, A, B, op, { tol, keep, name, verify, edgeTol, exactWhy: why });
      if (y.result) return y.result;
      surfaceWhy = y.why;
    }
  }
  if (!M || !M.Manifold || !M.Mesh) fail('nurbs.err.bool_engine', { why, ...(surfaceWhy ? { surfaceWhy } : {}) });
  const FA = facesOf(doc, a), FB = facesOf(doc, b), FALL = [...FA, ...FB];
  // the engine's input stays what it was before the topology existed (faces joined by nearness: the mesh path's numbers do not move);
  // only an input that does not close that way is joined by its exact topology instead (a fitted edge's points lie on chords
  // between sewn points, off the faces: never used here)
  let sa = sew(FA, { tol }), sb = sew(FB, { tol });
  if (!sa.closed && !exactWhy(doc, a)) sa = sew(FA, { tol, brep: A.brep });
  if (!sb.closed && !exactWhy(doc, b)) sb = sew(FB, { tol, brep: B.brep });
  mustClose(sa, A.name || A.id); mustClose(sb, B.name || B.id);
  const ba = bboxOf(sa.positions), bb = bboxOf(sb.positions);
  const mid = [0, 1, 2].map((k) => (Math.min(ba.lo[k], bb.lo[k]) + Math.max(ba.hi[k], bb.hi[k])) / 2);
  const size = Math.max(ba.size, bb.size);

  const live = [];
  const own = (x) => { live.push(x); return x; };
  let out;
  try {
    let ma, mb;
    try { ma = own(new M.Manifold(own(engineMesh(M, sa, 0, mid)))); } catch { fail('nurbs.err.bool_input', { name: A.name || A.id }); }
    try { mb = own(new M.Manifold(own(engineMesh(M, sb, FA.length, mid)))); } catch { fail('nurbs.err.bool_input', { name: B.name || B.id }); }
    if (typeof ma.status === 'function' && ma.status() !== 'NoError') fail('nurbs.err.bool_input', { name: A.name || A.id });
    if (typeof mb.status === 'function' && mb.status() !== 'NoError') fail('nurbs.err.bool_input', { name: B.name || B.id });
    const r = own(op === 'union' ? ma.add(mb) : op === 'subtract' ? ma.subtract(mb) : ma.intersect(mb));
    if (r.isEmpty()) fail('nurbs.err.bool_empty', { op });
    out = r.getMesh();
  } finally { for (const x of live) try { x.delete?.(); } catch { /* already gone */ } }

  const np = out.numProp, VP = out.vertProperties, TV = out.triVerts, FID = out.faceID, nt = TV.length / 3, npv = VP.length / np;
  if (!nt) fail('nurbs.err.bool_empty', { op });
  // property vertex → one id per point
  const canon = new Uint32Array(npv); for (let i = 0; i < npv; i++) canon[i] = i;
  if (out.mergeFromVert) for (let i = 0; i < out.mergeFromVert.length; i++) canon[out.mergeFromVert[i]] = out.mergeToVert[i];
  // every corner back on its own exact surface. A point where faces meet (a new intersection, or an old edge) is moved onto all of
  // them at once — alternating projections onto each face's surface, averaged, until it stops moving — so every face's loop goes
  // through the SAME point; what is left (its distance to each surface) is the residual. deviation = how far the engine's points
  // had to move. Both are measured on the exact surfaces.
  const [, sizeAll] = [0, Math.max(ba.size, bb.size)];
  const side = (x, x0, lo, hi) => (Math.abs(x - x0) > (hi - lo) / 2 ? x + Math.sign(x0 - x) * (hi - lo) : x);
  const at = new Map();   // canonical point → Map(face → [property vertices])
  for (let t = 0; t < nt; t++) {
    const f = FID ? FID[t] : 0;
    for (let j = 0; j < 3; j++) {
      const pv = TV[t * 3 + j], c = canon[pv];
      let m = at.get(c); if (!m) at.set(c, m = new Map());
      let l = m.get(f); if (!l) m.set(f, l = []);
      if (!l.includes(pv)) l.push(pv);
    }
  }
  const refined = new Map();
  let deviation = 0, residual = 0, meeting = 0, tangentFixed = 0;
  for (const [c, m] of at) {
    const p0 = [VP[c * np] + mid[0], VP[c * np + 1] + mid[1], VP[c * np + 2] + mid[2]];
    const fs = [...m.keys()].filter((f) => f < FALL.length);
    const uv = new Map(fs.map((f) => { const pv = m.get(f)[0]; return [f, [VP[pv * np + 3], VP[pv * np + 4]]]; }));
    let p = p0, qs = [];
    for (let it = 0; it < (fs.length > 1 ? 24 : 1); it++) {
      qs = fs.map((f) => { const r = S.closestPoint(FALL[f].surface, p, { uv0: uv.get(f) }); uv.set(f, [r.u, r.v]); return r.point; });
      const pn = [0, 1, 2].map((k) => qs.reduce((x, q) => x + q[k], 0) / qs.length);
      const moved = V.dist(pn, p);
      p = pn;
      if (moved < 1e-10 * sizeAll) break;
    }
    // two faces that are TANGENT along a known line (a fillet and the face it runs into; blend.js says which): their meeting is
    // ill-conditioned (a point may slide across the line by √(2·noise·radius)), so a point on both is put on that line exactly
    for (const tg of tangent) {
      const fi = fs.find((f) => FALL[f].surface === tg.s), fj = fs.find((f) => FALL[f].surface === tg.with);
      if (fi === undefined || fj === undefined) continue;
      const [ua, ub] = tg.dir === 'u' ? S.domainU(tg.s) : S.domainV(tg.s), at = tg.end === 0 ? ua : ub;
      const cur = uv.get(fi), nu = tg.dir === 'u' ? [at, cur[1]] : [cur[0], at];
      uv.set(fi, nu);
      p = S.point(tg.s, nu[0], nu[1]);
      qs = fs.map((f) => { if (f === fi) return p; const r = S.closestPoint(FALL[f].surface, p, { uv0: uv.get(f) }); uv.set(f, [r.u, r.v]); return r.point; });
      tangentFixed++;
      break;
    }
    if (fs.length > 1) { meeting++; for (const q of qs) residual = Math.max(residual, V.dist(p, q)); }
    deviation = Math.max(deviation, V.dist(p, p0));
    for (const f of fs) {
      const s = FALL[f].surface, [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), [u, v] = uv.get(f);
      // a closed direction wraps (u = 1 is u = 0 there): each property vertex stays on the side it came from, or the seam is lost
      const here = S.point(s, u, v), tiny = 1e-9 * sizeAll;
      for (const pv of m.get(f)) {
        let ru = side(u, VP[pv * np + 3], ua, ub), rv = side(v, VP[pv * np + 4], va, vb);
        // at a pole one parameter says nothing (every value is the same point): keep the one the corner came with
        const cu = Math.min(ub, Math.max(ua, VP[pv * np + 3])), cv = Math.min(vb, Math.max(va, VP[pv * np + 4]));
        if (V.dist(S.point(s, cu, rv), here) < tiny) ru = cu;
        if (V.dist(S.point(s, ru, cv), here) < tiny) rv = cv;
        refined.set(pv, [ru, rv]);
      }
    }
  }
  const onSurface = (pv) => refined.get(pv);
  // triangles by face
  const byFace = new Map();
  for (let t = 0; t < nt; t++) {
    const f = FID ? FID[t] : 0;
    if (!(f < FALL.length)) fail('nurbs.err.bool_input', { name: '' });
    let l = byFace.get(f); if (!l) byFace.set(f, l = []); l.push(t);
  }
  const used = new Set([...doc.items.map((i) => i.id), ...solids(doc).map((x) => x.id)]);
  const newItems = [];
  let slivers = 0;
  for (const [f, list] of [...byFace].sort((x, y) => x[0] - y[0])) {
    const src = FALL[f], s = src.surface;
    const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), DU = ub - ua, DV = vb - va;
    const uvOf = (t, j) => onSurface(TV[t * 3 + j], f);
    // which way the face's triangles run in (u, v)
    let signed = 0;
    const dir = new Map();
    for (const t of list) {
      const p = [0, 1, 2].map((j) => uvOf(t, j));
      signed += ((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]));
      for (let j = 0; j < 3; j++) dir.set(ekey(canon[TV[t * 3 + j]], canon[TV[t * 3 + (j + 1) % 3]]), { t, j });
    }
    // open edges of this face's region (twin missing, or across a seam: the (u, v) jumps), chained into loops
    const qk = (pv) => { const q = refined.get(pv); return canon[pv] + ':' + Math.round((q[0] - ua) / DU * 1e5) + ',' + Math.round((q[1] - va) / DV * 1e5); };
    const next = new Map(), node = new Map();
    for (const t of list) for (let j = 0; j < 3; j++) {
      const p0 = TV[t * 3 + j], p1 = TV[t * 3 + (j + 1) % 3];
      const tw = dir.get(ekey(canon[p1], canon[p0]));
      let boundary = !tw;
      if (tw) {
        const x0 = uvOf(t, j), y0 = uvOf(tw.t, (tw.j + 1) % 3);   // the same point seen from the twin
        if (Math.abs(x0[0] - y0[0]) > DU * 0.25 || Math.abs(x0[1] - y0[1]) > DV * 0.25) boundary = true;
      }
      if (!boundary) continue;
      const k0 = qk(p0), k1 = qk(p1);
      if (k0 === k1) continue;
      node.set(k0, refined.get(p0)); node.set(k1, refined.get(p1));
      let l = next.get(k0); if (!l) next.set(k0, l = []); l.push(k1);
    }
    // chain the open edges into loops; a chain that stops at a pole (a collapsed patch edge has no triangle edges) carries on from
    // another (u, v) of the same point, i.e. straight along the collapsed edge
    const sameAt = new Map();
    for (const k of next.keys()) { const c = k.slice(0, k.indexOf(':')); let l = sameAt.get(c); if (!l) sameAt.set(c, l = []); l.push(k); }
    const loops = [];
    let broken = 0;
    for (const start of [...next.keys()]) {
      while ((next.get(start) || []).length) {
        const L = [start];
        let cur = start, closed = false, guard = 0;
        while (guard++ < 1e6) {
          let l = next.get(cur);
          if (!l || !l.length) {
            const c = cur.slice(0, cur.indexOf(':'));
            const alt = (sameAt.get(c) || []).find((k) => k !== cur && (next.get(k) || []).length);
            if (!alt) break;
            if (alt === start) { closed = true; break; }
            L.push(alt); cur = alt; l = next.get(cur);
          }
          const to = l.pop();
          if (to === start) { closed = true; break; }
          L.push(to); cur = to;
        }
        if (closed && L.length >= 3) loops.push(L.map((k) => node.get(k))); else broken++;
      }
    }
    if (broken) fail('nurbs.err.bool_trim', { name: src.name || src.id, why: 'open' });
    const sign = signed >= 0 ? 1 : -1;
    // a region narrower than half the tolerance is the engine's noise where faces touch within the chord tolerance (a fillet's wall
    // along its touch line, a face tangent to another): left out and counted (0.9 SU.747c); the re-sew below says whether the rest closes
    const width = (L) => {
      let per = 0;
      const P3 = L.map((q) => S.point(s, q[0], q[1]));
      for (let i = 0; i < P3.length; i++) per += V.dist(P3[i], P3[(i + 1) % P3.length]);
      const cu = L.reduce((x, q) => x + q[0], 0) / L.length, cv = L.reduce((x, q) => x + q[1], 0) / L.length, D = S.derivs(s, cu, cv, 1);
      return 2 * Math.abs(shoelace(L)) * V.len(V.cross(D[1][0], D[0][1])) / Math.max(per, 1e-300);
    };
    const fixed = loops.map((L) => (sign > 0 ? L : L.slice().reverse())).map((L) => simplify(s, L, tol)).filter((L) => Math.abs(shoelace(L)) > 1e-12 * DU * DV)
      .filter((L) => { if (width(L) >= tol / 2) return true; slivers++; return false; });
    const outers = fixed.filter((L) => shoelace(L) > 0).sort((x, y) => shoelace(y) - shoelace(x));
    const holes = fixed.filter((L) => shoelace(L) < 0);
    const groups = outers.map((o) => ({ o, h: [] }));
    const loose = [];
    for (const h of holes) {
      const g = groups.filter((x) => inPoly(x.o, h[0][0], h[0][1])).sort((x, y) => shoelace(x.o) - shoelace(y.o))[0];
      if (g) g.h.push(h); else loose.push(h);
    }
    if (!fixed.length) continue;   // only slivers: the face is not in the result
    if (!groups.length && loose.length) groups.push({ o: null, h: loose });   // only holes: the whole patch minus them
    for (const g of groups) {
      let tr = null;
      if (g.o && T.wholePatch(s, g.o)) g.o = null;   // the face kept its four edges: no outer loop
      if (g.o || g.h.length) {
        try {
          if (g.o) tr = T.addLoop(s, null, g.o);
          for (const h of g.h) tr = T.addLoop(s, tr, h, { hole: true });
        } catch (e) { fail('nurbs.err.bool_trim', { name: src.name || src.id, why: e && e.code ? e.code : '' }); }
      }
      const it = { id: nextItemId(doc, used), name: src.name || '', kind: 'surface', surface: s };
      if (tr) it.trim = tr;
      newItems.push(it);
    }
  }
  if (!newItems.length) fail('nurbs.err.bool_empty', { op });
  // the new patch set: inputs out (unless kept), result faces and their solid in
  let d = doc;
  if (!keep) d = removeSolid(removeSolid(d, a, { faces: true }), b, { faces: true });
  const sid = (() => { let n = solids(d).length + 1; while (used.has('b' + n)) n++; used.add('b' + n); return 'b' + n; })();
  const nm = cleanName(name || A.name || '');
  d = withSolids({ ...d, items: [...d.items, ...newItems] }, [...solids(d), { id: sid, name: nm, faces: newItems.map((i) => i.id) }]);

  // the engine's own volume of the result, and the faces sewn again from their exact surfaces and new trims
  let vEngine = 0;
  for (let t = 0; t < nt; t++) {
    const p = [0, 1, 2].map((j) => { const i = TV[t * 3 + j]; return [VP[i * np], VP[i * np + 1], VP[i * np + 2]]; });
    vEngine += V.dot(p[0], V.cross(p[1], p[2])) / 6;
  }
  let again = null;
  try { again = sew(newItems, { tol }); } catch { again = null; }
  const report = {
    op, tol, deviation, residual, meeting, faces: newItems.length, triangles: nt, volume: vEngine, area: again ? again.area : null,
    slivers, tangentFixed, closedAgain: !!(again && again.closed), openAgain: again ? again.openEdges + again.nonManifold : null, volumeAgain: again ? again.volume : null,
    size, method: 'mesh', why, ...(surfaceWhy ? { surfaceWhy } : {}),
  };
  // 0.12 KRN.1 phase 2: the result's topology is found from its faces (the mesh path made the trims; where both faces of an edge are
  // analytic and their curve is known, the edge gets it)
  if (topology && again && again.closed) { const t = deriveTopology(d, sid, { tol }); d = t.doc; report.topology = t.report; }
  return { doc: d, id: sid, report };
}
