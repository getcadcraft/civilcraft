/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * iges.js — cc-nurbs (0.8 SU.747b, session `nurbs`): IGES for what cc-nurbs makes: entity 126 (rational B-spline curve), entity
 * 128 (rational B-spline surface) and, since 0.9 DC.54 S2 (session `nurbs-09`), entity 144 (trimmed parametric surface) with its
 * boundaries as entity 142 (curve on a parametric surface: the loop in the patch's (u, v) plane as a degree-1 126 with z = 0, and the
 * same loop on the surface in model space), written and read back. Reading also takes a 142 whose (u, v) curve is a 102 (composite
 * curve) of 126 pieces, and a 142 with only the model-space curve (projected onto the surface). DOM-free. No other session owns IGES.
 *
 * Solids (0.9 SU.747c, session `nurbs-s3-09`, owner's order 2026-11-06): a solid whose faces pair up edge for edge (step.js shellOf) is written as
 * ONE entity 186 (manifold solid B-rep object) -> 514 form 1 (closed shell) -> 510 form 1 (faces, each over its own 128) -> 508 form 1 (loops of
 * edge uses) -> 504 form 1 (ONE edge list: a degree-1 126 per edge, vertex indexes) -> 502 form 1 (ONE vertex list); read back the same way as a
 * solid of the patch set. Written from IGES 5.3 § 4.49 (entity 186, pp. 197-200), § 4.143 (502, pp. 514-515), § 4.144 (504, pp. 516-517), § 4.145
 * (508, pp. 518-519), § 4.146 (510, pp. 520-521), § 4.147 (514, pp. 522-523); US PRO 1996, copyright: the PDF is NOT in refs/, it is cited
 * (http://www.uspro.org/documents/IGES5-3_forDownload.pdf, archived web.archive.org/web/20120821190122/ the same address). The spec marks these
 * entities 'not tested' (§ 1.9). Faces' loops are relative to the underlying surface's normal (the face entity knows no shell), the shell's
 * orientation flag per face says whether the face-use is turned; the parameter-space curves of an edge use are left out (K = 0, allowed).
 *
 * True edge curves (0.12 KRN.1 phase 3, session `krn-phase3`). A solid that carries its exact topology (brep.js: `doc.solids[i].brep`) is
 * written FROM THE TOPOLOGY, as step.js does: the 502 list is the topology's vertices, every 504 edge's model-space curve is the edge's TRUE
 * curve as an entity 126 — the exact rational B-spline of a line, circle or ellipse piece (analytic.toNurbs: a circle written this way IS the
 * circle), the cubic fitted to an ssi (formula) edge within analytic.FIT_TOL and measured (analytic.fitSsi), a `bspline` edge its own curve —
 * the 508 loops are the topology's loops, each 510 face is on its item's 128; a face on a patch that closes on itself also gets the patch's
 * seam as an edge used both ways, as every 0.9 file had it (see `seamed` below: without it another reader lays such a face out wrongly).
 * Only structures the 0.9 writer already wrote from the cited sections are used: NO new entity type. Left as before (the sewn shell with
 * degree-1 126 edges, report `curves: 'polyline'`): a solid with no topology, one with a face that has no edge at all (a whole sphere, a
 * whole torus), and one of several shells (voids: the 186's void-shell parameters are not written — the text of § 4.49 is not in refs/ to
 * write them from). Entities 100, 104, 110 (arc, conic, line) and 190-198 (analytic surfaces) are NOT written or read: the IGES 5.3 text is
 * not in refs/ (searched 2026-11-24) and nothing here is written from memory; 126 and 128 carry the same geometry exactly.
 * Reading: a 186's own vertices, edges and loops come back as the solid's topology; a 126 edge between two recognised analytic faces is given
 * the exact curve it lies on (brep.exactEdge, as step.readStep does), any other edge stays a `bspline` record marked fitted with its measured
 * distance from its faces; the result is checked as untrusted topology (brep.cleanBrep) and, when every face is analytic, the faces are laid
 * out again from it (brep.toFaces: exact patches, polygon trims sampled from the shared edges). A file whose own topology does not hold, or
 * leaves an edge between two analytic faces off their intersection, is read as before 0.12 phase 3 (topology found by sewing the faces).
 *
 * Written from the published specification only: Initial Graphics Exchange Specification (IGES) 5.3 (U.S. Product Data
 * Association, 1996), § 2.2 file structure (Start, Global, Directory Entry, Parameter Data, Terminate sections, 80-column
 * records), § 2.2.4.3 Global parameters, § 2.2.4.4 Directory Entry fields, § 4.5 entity 102, § 4.23 entity 126, § 4.24 entity 128,
 * § 4.31 entity 142, § 4.32 entity 144. No IGES library's code read.
 *
 *   writeIges(doc, { name, author, org, time, topology = true, seams = true }) → text (units mm: Global unit flag 2); a trimmed surface →
 *     144 + 142 per loop; topology: false writes every solid as before phase 3 (sewn shell, polyline edges); seams: false leaves the
 *     topology's loops as they are (no seam edges: our reader takes it, others may not)
 *   writeIgesReport(doc, opts) → { text, solids: [{ id, name, closed, curves: 'exact' | 'fitted' | 'polyline', faces, edges, vertices, loops,
 *     euler, why; from the topology also: topology: true, seams (faces given their patch's seam), seamless (faces on a closed patch left
 *     without), fitted (ssi edge pieces written as fitted cubics), fitDev (their largest measured distance from the formula, mm),
 *     fittedEdges (`bspline` edges), edgeKinds { line, circle, ellipse, ssi, bspline } (edges, vertices, loops and edgeKinds count what is
 *     in the FILE: an edge a seam crosses is two pieces); a solid WITH topology written the old way: topologyWhy }] }
 *   readIgesReport(text) → { doc, solids: [{ id, name, faces, topology: 'file' | 'derived' | 'none', curves: 'exact' | 'fitted' | null,
 *     edges, upgraded (126 edges given their exact curve), upgradeOff (their largest measured distance from it, mm), fittedEdges, fitDev,
 *     relaid, fileWhy (why the file's own topology was not used) }] }
 *   readIges(text) → doc (every 144 as a trimmed surface; every 126 and 128 no 144 uses; units converted to mm) — NurbsError nurbs.err.iges_*
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as D from './doc.js';
import * as T from './trim.js';
import * as SO from './solid.js';
import * as V from './vec.js';
import * as AN from './analytic.js';
import * as BR from './brep.js';
import { shellOf, trimFromLoops } from './step.js';

const { fail } = C;
export const MAX_BYTES = 200 * 1024 * 1024;

const num = (x) => {
  if (!Number.isFinite(x)) fail('nurbs.err.iges_number');
  if (Number.isInteger(x) && Math.abs(x) < 1e15) return x + '.';
  return String(x).toUpperCase().replace('E', 'D');
};
const holl = (s) => { const a = String(s).replace(/[^\x20-\x7e]/g, '?'); return a.length ? a.length + 'H' + a : ''; };

/** Free-format parameters cut into records of `width` columns at delimiters. */
function wrap(tokens, width) {
  const out = [];
  let line = '';
  for (let k = 0; k < tokens.length; k++) {
    let tk = tokens[k] + (k === tokens.length - 1 ? ';' : ',');
    while (tk.length > width) { // a very long token (a Hollerith name): split it as it stands
      if (line) { out.push(line); line = ''; }
      out.push(tk.slice(0, width)); tk = tk.slice(width);
    }
    if (line.length + tk.length > width) { out.push(line); line = ''; }
    line += tk;
  }
  if (line) out.push(line);
  return out;
}

const rec = (body, letter, n) => body.padEnd(72, ' ').slice(0, 72) + letter + String(n).padStart(7, '0');
const f8 = (x) => String(x).padStart(8, ' ').slice(-8);

const TAU = 2 * Math.PI, wrapPi = (x) => x - TAU * Math.round(x / TAU);
/** How near a seam must pass a vertex (radians about the surface's axis) to go through it rather than cut the edge beside it. */
export const SEAM_AT_VERTEX = 1e-10;
/**
 * 0.12 KRN.1 phase 3: the topology as a face over a 128 needs it. A solid's topology has no seam edges (a cylinder's wall between two
 * circles is two loops), but a 510 face lies on a 128 PATCH, and a loop that runs once round a patch that closes on itself is not a
 * closed curve in the patch's parameter plane; the 0.9 writer's faces always carried the patch's seam as an edge used both ways, and the
 * OpenCascade test oracle reads a wall without one wrongly (2026-11-24: plate with 4 holes, 'valid', 14 faces, volume 2.3 % off). So, as
 * the 0.9 files had it, a face on a patch closed in one direction gets its patch's own seam as an edge:
 *   - two loops running once round, opposite ways (a band): each is cut where the seam crosses it (a new vertex, unless it crosses at one),
 *     and they become ONE loop: first loop, seam, second loop, seam back;
 *   - one loop running round and the patch ending in a point on the face's side (a sphere's or cone's cap): loop, seam to that pole, seam back;
 *   - no loop running round, on a patch with a pole at both ends (a sphere with holes): one more loop, the seam from pole to pole and back.
 * The seam edge's curve is the patch's own boundary curve (an exact piece of the 128: a ruling of a cylinder or cone is its 2-point
 * line), its ends put on its two vertices. The edges are the topology's own curves, cut at the crossings only; reading drops the seam
 * again. A face this does not cover (a patch closed both ways, loops that run round more than once, a hole across the seam) keeps the
 * topology's loops as they are and is counted in `seamless`.
 * → { vertices, edges: [{ c, t, v } | { seam: true, curve, v }], loops: [[[co-edge]]] per face, outer: [bool] per face, seams, seamless }
 */
function seamed(topo, its) {
  const vertices = topo.vertices.map((p) => p.slice()), edges = topo.edges.map((e) => ({ c: e.c, t: e.t.slice(), v: e.v.slice() }));
  let loops = topo.faces.map((f) => f.loops.map((L) => L.slice())), seams = 0, seamless = 0;
  const outer = topo.faces.map((f) => topo.surfaces[f.s].kind === 'plane' || f.loops.length === 1);
  const startOf = (ce) => (ce > 0 ? edges[ce - 1].v[0] : edges[-ce - 1].v[1]);
  const cut = (ei, t) => {
    const e = edges[ei], nv = vertices.length, j = edges.length + 1;
    vertices.push(AN.cpoint(e.c, t));
    edges.push({ c: e.c, t: [t, e.t[1]], v: [nv, e.v[1]] }); e.t = [e.t[0], t]; e.v = [e.v[0], nv];
    loops = loops.map((F) => F.map((L) => L.flatMap((ce) => (Math.abs(ce) - 1 !== ei ? [ce] : ce > 0 ? [ce, j] : [-j, ce]))));
    return nv;
  };
  topo.faces.forEach((f, k) => {
    const rec = topo.surfaces[f.s], s = its[k].surface;
    if (rec.kind === 'plane' || rec.kind === 'nurbs' || !f.loops.length) return;
    const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), size = S.size(s), um = (ua + ub) / 2, vm = (va + vb) / 2;
    const meets = (g) => [0, 0.37, 0.71, 1].every((x) => g(x) < 1e-9 * size);
    const wrapU = meets((x) => V.dist(S.point(s, ua, va + (vb - va) * x), S.point(s, ub, va + (vb - va) * x)));
    const wrapV = meets((x) => V.dist(S.point(s, ua + (ub - ua) * x, va), S.point(s, ua + (ub - ua) * x, vb)));
    if (!wrapU && !wrapV) return;   // a patch that does not close on itself: its face's loops are closed in its parameter plane
    const done = (() => {
      if (wrapU && wrapV) return false;
      const iso = S.edgeCurve(s, wrapU ? 'u0' : 'v0'), [ia, ib] = C.domain(iso);
      // the seam is a meridian of the record: one angle about its axis all along
      const ths = [0.21, 0.5, 0.83].map((x) => AN.chart(rec, C.point(iso, ia + (ib - ia) * x))[0]), th0 = ths[1];
      if (ths.some((t) => Math.abs(wrapPi(t - th0)) > 1e-9)) return false;
      const W = f.loops.map((L) => BR.winding(topo, rec, L));
      if (W.some((w) => w[1] !== 0 || Math.abs(w[0]) > 1)) return false;
      const round = W.map((w, i) => (w[0] ? i : -1)).filter((i) => i >= 0);
      if (round.length > 2 || (round.length === 2 && W[round[0]][0] + W[round[1]][0] !== 0)) return false;
      // where the seam crosses a loop: at a vertex, or inside an edge (found by halving, to the last bit of the parameter)
      const g = (e, t) => wrapPi(AN.chart(rec, AN.cpoint(e.c, t))[0] - th0);
      const crossings = (L) => {
        const at = new Map();
        let n0 = 0;
        for (const ce of L) {
          const ei = Math.abs(ce) - 1, e = edges[ei], n = e.c.kind === 'line' ? 8 : Math.max(16, Math.ceil((e.t[1] - e.t[0]) / (Math.PI / 24)));
          let ta = e.t[0], ga = g(e, ta);
          if (Math.abs(ga) <= SEAM_AT_VERTEX) at.set('v' + e.v[0], { v: e.v[0] });
          for (let i = 1; i <= n; i++) {
            const tb = i === n ? e.t[1] : e.t[0] + (e.t[1] - e.t[0]) * i / n, gb = g(e, tb);
            if (Math.abs(gb) <= SEAM_AT_VERTEX) { if (i === n) at.set('v' + e.v[1], { v: e.v[1] }); else at.set('x' + n0++, { e: ei, t: tb }); }
            else if (ga * gb < 0 && Math.abs(ga) < 1 && Math.abs(gb) < 1 && Math.abs(ga) > SEAM_AT_VERTEX) {
              let lo = ta, hi = tb, gl = ga;
              for (let it = 0; it < 200; it++) { const m = (lo + hi) / 2; if (m <= lo || m >= hi) break; const gm = g(e, m); if (gm === 0) { lo = hi = m; break; } if ((gm < 0) === (gl < 0)) { lo = m; gl = gm; } else hi = m; }
              at.set('x' + n0++, { e: ei, t: (lo + hi) / 2 });
            }
            ta = tb; ga = gb;
          }
        }
        return [...at.values()];
      };
      const X = f.loops.map((L) => crossings(L));
      if (X.some((x, i) => x.length !== (W[i][0] ? 1 : 0))) return false;   // a hole across the seam; a loop that crosses it more than once
      // the patch's two ends along the seam: a pole (the boundary there is one point) or not
      const end = (hi) => (wrapU ? [S.point(s, ua, hi ? vb : va), S.point(s, um, hi ? vb : va)] : [S.point(s, hi ? ub : ua, va), S.point(s, hi ? ub : ua, vm)]);
      const pole = [false, true].map((hi) => { const [a, b] = end(hi); return V.dist(a, b) <= 1e-9 * size; });
      if (round.length === 1 && !pole[0] && !pole[1]) return false;
      if (round.length === 0 && !(pole[0] && pole[1])) return false;
      // the seam's piece between two of its points, ends put on them
      const piece = (P, Q) => {
        if (iso.deg === 1 && iso.cvs.length === 2 && !iso.w) return C.line(P, Q);
        const a = C.closestParam(iso, P), b = C.closestParam(iso, Q);
        if (a.d > 1e-8 * size || b.d > 1e-8 * size || a.u === b.u) return null;
        const c = a.u < b.u ? C.segment(iso, a.u, b.u) : C.reverse(C.segment(iso, b.u, a.u));
        const cvs = c.cvs.map((q) => q.slice()); cvs[0] = P.slice(); cvs[cvs.length - 1] = Q.slice();
        return { ...c, cvs };
      };
      const cutAt = (i) => { const x = X[i][0]; return x.v !== undefined ? x.v : cut(x.e, x.t); };
      const turned = (i, v) => { const L = loops[k][i], j = L.findIndex((ce) => startOf(ce) === v); return j < 0 ? null : [...L.slice(j), ...L.slice(0, j)]; };
      const poleVertex = (hi) => { vertices.push(end(hi)[0]); return vertices.length - 1; };
      let a, b, first, second = [];
      if (round.length === 2) {
        a = cutAt(round[0]); b = cutAt(round[1]);
        first = turned(round[0], a); second = turned(round[1], b);
      } else if (round.length === 1) {
        a = cutAt(round[0]); first = turned(round[0], a);
        if (!first) return false;
        // the face is on the loop's left (about the way out): the seam leaves the loop to that side, towards the pole there
        const ce = first[0], e = edges[Math.abs(ce) - 1], t = ce > 0 ? e.t[0] : e.t[1], tan = V.mul(AN.cderiv(e.c, t), ce > 0 ? 1 : -1);
        const left = V.cross(V.mul(AN.normalAt(rec, vertices[a]), f.out), tan), pa = C.closestParam(iso, vertices[a]).u;
        const h = (ib - ia) * 1e-3, dir = V.sub(C.point(iso, Math.min(ib, pa + h)), C.point(iso, Math.max(ia, pa - h))), hi = V.dot(left, dir) > 0;
        if (!pole[hi ? 1 : 0]) return false;
        b = poleVertex(hi);
      } else { a = poleVertex(false); b = poleVertex(true); }
      if ((round.length && !first) || (round.length === 2 && !second) || a === b) return false;
      const curve = piece(vertices[a], vertices[b]);
      if (!curve) return false;
      edges.push({ seam: true, curve, v: [a, b] });
      const sj = edges.length, rest = loops[k].filter((_, i) => !round.includes(i));
      loops[k] = [[...(first || []), sj, ...second, -sj], ...rest];
      outer[k] = true; seams++;
      return true;
    })();
    if (!done) { seamless++; outer[k] = f.loops.length === 1; }
  });
  return { vertices, edges, loops, outer, seams, seamless };
}

/** writeIges plus what was written for each solid: { text, solids: [{ id, name, closed (one 186), faces, edges, vertices, loops, euler, why }] } */
export function writeIgesReport(doc, opts = {}) { const out = { solids: [] }; out.text = writeIges(doc, { ...opts, _report: out }); return out; }

export function writeIges(doc, { name = 'nurbs', author = '', org = '', time = null, topology = true, seams = true, _report = null } = {}) {
  const d = D.cleanDoc(doc);
  const when = (time || new Date().toISOString()).replace(/[-:]/g, '').replace('T', '.').slice(0, 15);
  const start = ['CadCraft cc-nurbs patch set: B-spline curves (126), B-spline surfaces (128), trimmed surfaces (144, 142), solids (186, 514, 510, 508, 504, 502).'];
  let maxc = 1;
  for (const it of d.items) for (const q of it.kind === 'curve' ? it.curve.cvs : it.surface.cvs.flat()) for (const x of q) maxc = Math.max(maxc, Math.abs(x));
  const global = [
    '1H,', '1H;', holl('CadCraft'), holl(name + '.igs'), holl('CadCraft cc-nurbs'), holl('cc-nurbs 0.8'), '32', '38', '6', '308', '15', holl(name),
    '1.', '2', '2HMM', '1', '1.', holl(when), '1.D-6', num(maxc), holl(author), holl(org), '11', '0', holl(when),
  ];
  const ents = [];
  const push = (e) => { ents.push(e); return 2 * (ents.length - 1) + 1; };   // → its Directory Entry number
  const curve126 = (c, label, status, plane = null) => {
    const K = c.cvs.length - 1, M = c.deg, w = c.w || c.cvs.map(() => 1);
    const [a, b] = C.domain(c);
    // PROP1 planar: a (u, v) curve lies in z = 0 (normal 0, 0, 1)
    return push({ type: 126, form: 0, label, status, ints: 7, params: [126, K, M, plane ? 1 : 0, 0, c.w ? 0 : 1, 0, ...c.knots, ...w, ...c.cvs.flat(), a, b, ...(plane || [0, 0, 0])] });
  };
  const surface128 = (s, label, status) => {
    const K1 = s.cvs.length - 1, K2 = s.cvs[0].length - 1;
    const W = [], X = [];
    for (let j = 0; j <= K2; j++) for (let i = 0; i <= K1; i++) { W.push(s.w ? s.w[i][j] : 1); X.push(...s.cvs[i][j]); }
    const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
    return push({ type: 128, form: 0, label, status, ints: 10, params: [128, K1, K2, s.degU, s.degV, 0, 0, s.w ? 0 : 1, 0, 0, ...s.knotsU, ...s.knotsV, ...W, ...X, ua, ub, va, vb] });
  };
  // status (DE field 9): physically dependent entities under a 144 = 01 subordinate; a (u, v) curve's use = 05 (2D parametric)
  const DEP = '00010000', DEP2D = '00010500';
  // solids: one 186 each when the faces pair up; else (and for faces outside a solid) as below
  // (`ints` = how many leading parameters are integers. 0.12 phase 3: the 502's count and the 504's last vertex index were one short of
  // it and so written with a decimal point, '8.' — the OpenCascade test oracle refused both lists for it, 2026-11-24; they are integers)
  const inSolid = new Set(), solidsOut = [];
  for (const b of SO.solids(d)) {
    const its = b.faces.map((f) => d.items.find((i) => i.id === f)).filter(Boolean);
    // 0.12 KRN.1 phase 3: a solid that carries its topology is written from it (see the header); what cannot be falls through
    let topoWhy = null;
    const topo = topology && b.brep && Array.isArray(b.brep.sig) && its.length === b.brep.faces.length && BR.check(b.brep).ok && its.every((it, k) => BR.sigOf(it) === b.brep.sig[k]) ? b.brep : null;
    if (topo) {
      if (topo.faces.some((f) => !f.loops.length)) topoWhy = 'face_without_edges';   // a whole sphere or torus: no 508 to write it by
      else if (BR.check(topo).shells !== 1) topoWhy = 'shells';   // voids / several shells: one 186 of one 514 cannot say it
      if (!topoWhy) {
        const W = seams ? seamed(topo, its) : { vertices: topo.vertices, edges: topo.edges, loops: topo.faces.map((f) => f.loops), outer: topo.faces.map((f) => topo.surfaces[f.s].kind === 'plane' || f.loops.length === 1), seams: 0, seamless: null };   // (seamless: null = not looked at)
        const vl = push({ type: 502, form: 1, label: b.id, status: '00010000', ints: 2, params: [502, W.vertices.length, ...W.vertices.flat()] });
        const kinds = { line: 0, circle: 0, ellipse: 0, ssi: 0, bspline: 0 };
        let fitted = 0, fitDev = 0;
        // each edge's own curve from its start vertex to its end vertex, as a 126 (an ssi edge: the cubic fitted to that piece, measured)
        const crv = W.edges.map((e) => {
          if (e.seam) return curve126(e.curve, b.id, DEP);
          kinds[e.c.kind]++;
          if (e.c.kind !== 'ssi') return curve126(AN.toNurbs(e.c, e.t[0], e.t[1]), b.id, DEP);
          const fit = AN.fitSsi(e.c, e.t[0], e.t[1]);
          fitted++; fitDev = Math.max(fitDev, fit.dev);
          return curve126(fit.curve, b.id, DEP);
        });
        const el = push({ type: 504, form: 1, label: b.id, status: '00010001', ints: 2 + 5 * W.edges.length, params: [504, W.edges.length, ...W.edges.flatMap((e, i) => [crv[i], vl, e.v[0] + 1, vl, e.v[1] + 1])] });
        const senses = [];
        const faceDe = topo.faces.map((f, k) => {
          const it = its[k], s = it.surface, rec = topo.surfaces[f.s];
          const sde = surface128(s, it.id, DEP);
          // the 128's own normal (Su × Sv) against the solid's way out of this face: the topology's `out` is about the record's normal
          let sense = f.out > 0;
          if (rec.kind !== 'nurbs') { const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), u = ua + (ub - ua) * 0.37, v = va + (vb - va) * 0.41; if (V.dot(S.normal(s, u, v), AN.normalAt(rec, S.point(s, u, v))) < 0) sense = !sense; }
          senses.push(sense);
          // the loop that reaches furthest first (a plane's outline; step.js names the same one FACE_OUTER_BOUND); a loop with the
          // patch's seam in it is the patch's outline and stays first
          const FL = W.loops[k], hasSeam = (L) => L.some((ce) => W.edges[BR.ceEdge(ce)].seam);
          const ext = FL.map((L) => { if (hasSeam(L)) return Infinity; const bx = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const ce of L) { const e = W.edges[BR.ceEdge(ce)], q = AN.cbox(e.c, e.t[0], e.t[1]); for (let j = 0; j < 3; j++) { bx[j] = Math.min(bx[j], q[j]); bx[j + 3] = Math.max(bx[j + 3], q[j + 3]); } } return V.dist(bx.slice(0, 3), bx.slice(3)); });
          const first = ext.indexOf(Math.max(...ext)), order = [first, ...FL.map((_, i) => i).filter((i) => i !== first)];
          // the topology's loops run counter-clockwise about the way out; a 510's loops are relative to its surface's own normal
          const loopDe = order.map((li) => {
            const L = FL[li], uses = sense ? L.map((ce) => ({ e: BR.ceEdge(ce), fwd: BR.ceFwd(ce) })) : L.slice().reverse().map((ce) => ({ e: BR.ceEdge(ce), fwd: !BR.ceFwd(ce) }));
            const params = [508, uses.length];
            for (const oe of uses) params.push(0, el, oe.e + 1, oe.fwd ? 1 : 0, 0);
            return push({ type: 508, form: 1, label: it.id, status: '00010000', ints: params.length, params });
          });
          // the outer loop flag: set where the first loop is an outline (a plane; a face with one loop; a loop with the patch's seam),
          // not where several loops go round a turned surface with no seam between them
          const of = W.outer[k] ? 1 : 0;
          return push({ type: 510, form: 1, label: it.id, status: '00010000', ints: 4 + loopDe.length, params: [510, sde, loopDe.length, of, ...loopDe] });
        });
        const shell = push({ type: 514, form: 1, label: b.id, status: '00010000', ints: 2 + 2 * faceDe.length, params: [514, faceDe.length, ...faceDe.flatMap((fd, i) => [fd, senses[i] ? 1 : 0])] });
        push({ type: 186, form: 0, label: b.id, status: '00000000', ints: 4, params: [186, shell, 1, 0] });
        for (const f of b.faces) inSolid.add(f);
        // counts: of the file (edges cut at seams, seam edges, seam vertices included); the solid's own are the topology's
        const nL = W.loops.reduce((n, F) => n + F.length, 0);
        solidsOut.push({ id: b.id, name: b.name, closed: true, topology: true, curves: kinds.bspline ? 'fitted' : 'exact', faces: topo.faces.length, edges: W.edges.length, vertices: W.vertices.length, loops: nL, euler: W.vertices.length - W.edges.length + topo.faces.length - (nL - topo.faces.length), seams: W.seams, seamless: W.seamless, fitted, fitDev, fittedEdges: kinds.bspline, edgeKinds: kinds });
        continue;
      }
    }
    let sh = null;
    try { sh = shellOf(its, {}); } catch (e) { sh = { fail: e && e.code ? e.code : 'error' }; }
    if (!sh || sh.fail) { solidsOut.push({ id: b.id, name: b.name, closed: false, why: sh ? sh.fail : 'error' }); continue; }
    const vl = push({ type: 502, form: 1, label: b.id, status: '00010000', ints: 2, params: [502, sh.verts.length, ...sh.verts.flat()] });
    const crv = sh.edges.map((e) => {   // no zero-length step (two equal points make a repeated knot)
      const pts = []; for (const q of e.pts) if (!pts.length || Math.hypot(q[0] - pts.at(-1)[0], q[1] - pts.at(-1)[1], q[2] - pts.at(-1)[2]) > 1e-9) pts.push(q);
      return curve126(C.polyline(pts.length > 1 ? pts : [e.pts[0], e.pts.at(-1)]), b.id, DEP);
    });
    const el = push({ type: 504, form: 1, label: b.id, status: '00010001', ints: 2 + 5 * sh.edges.length, params: [504, sh.edges.length, ...sh.edges.flatMap((e, i) => [crv[i], vl, e.v0 + 1, vl, e.v1 + 1])] });
    const faceDe = sh.faces.map((f) => {
      const sde = surface128(f.item.surface, f.item.id, DEP);
      // loops relative to the surface's own normal: a face whose surface points inward has them turned round
      const loopDe = f.loops.map((L) => {
        const uses = f.sense ? L : L.slice().reverse().map((oe) => ({ e: oe.e, fwd: !oe.fwd }));
        const params = [508, uses.length];
        for (const oe of uses) params.push(0, el, oe.e + 1, oe.fwd ? 1 : 0, 0);
        return push({ type: 508, form: 1, label: f.item.id, status: '00010000', ints: params.length, params });
      });
      return push({ type: 510, form: 1, label: f.item.id, status: '00010000', ints: 4 + loopDe.length, params: [510, sde, loopDe.length, 1, ...loopDe] });
    });
    const shell = push({ type: 514, form: 1, label: b.id, status: '00010000', ints: 2 + 2 * faceDe.length, params: [514, faceDe.length, ...faceDe.flatMap((fd, i) => [fd, sh.faces[i].sense ? 1 : 0])] });
    push({ type: 186, form: 0, label: b.id, status: '00000000', ints: 4, params: [186, shell, 1, 0] });
    for (const f of b.faces) inSolid.add(f);
    solidsOut.push({ id: b.id, name: b.name, closed: true, curves: 'polyline', ...sh.stats, ...(topoWhy ? { topologyWhy: topoWhy } : {}) });
  }
  if (_report) _report.solids = solidsOut;
  for (const it of d.items) {
    if (inSolid.has(it.id)) continue;
    if (it.kind === 'curve') { curve126(it.curve, it.id, '00000000'); continue; }
    const s = it.surface;
    if (!it.trim) { surface128(s, it.id, '00000000'); continue; }
    const sde = surface128(s, it.id, DEP);
    const onSurface = (L) => {
      const ring = [...L, L[0]];
      const b = curve126(C.polyline(ring.map((q) => [q[0], q[1], 0])), it.id, DEP2D, [0, 0, 1]);
      const P3 = [], size = S.size(s);   // no zero-length step where two (u, v) points are one point in space (a seam, a pole)
      for (const { p } of [...T.onSurface(s, L), { p: S.point(s, L[0][0], L[0][1]) }]) if (!P3.length || Math.hypot(p[0] - P3.at(-1)[0], p[1] - P3.at(-1)[1], p[2] - P3.at(-1)[2]) > 1e-9 * size) P3.push(p);   // each (u, v) step followed on the surface
      const m = curve126(C.polyline(P3.length > 1 ? P3 : [P3[0], P3[0]]), it.id, DEP);
      // CRTN 0 (unspecified), SPTR, BPTR, CPTR, PREF 1 (the (u, v) curve on the surface is the one to use)
      return push({ type: 142, form: 0, label: it.id, status: DEP, ints: 6, params: [142, 0, sde, b, m, 1] });
    };
    const outer = it.trim.outer ? onSurface(it.trim.outer) : 0;
    const holes = it.trim.holes.map(onSurface);
    push({ type: 144, form: 0, label: it.id, status: '00000000', ints: 5 + holes.length, params: [144, sde, outer ? 1 : 0, holes.length, outer, ...holes] });
  }
  const dir = [], par = [];
  ents.forEach((e, k) => {
    const de = 2 * k + 1;
    const toks = e.params.map((x, i) => (i < e.ints ? String(x) : num(x)));
    const lines = wrap(toks, 64);
    const first = par.length + 1;
    lines.forEach((ln) => par.push(ln.padEnd(64, ' ') + ' ' + String(de).padStart(7, ' ')));
    const lbl = String(e.label).slice(0, 8);
    dir.push(f8(e.type) + f8(first) + f8(0) + f8(0) + f8(0) + f8(0) + f8(0) + f8(0) + (e.status || '00000000'));
    dir.push(f8(e.type) + f8(0) + f8(0) + f8(lines.length) + f8(e.form) + f8('') + f8('') + lbl.padStart(8, ' ') + f8(0));
  });
  const S1 = start.map((t, i) => rec(t, 'S', i + 1));
  const G1 = wrap(global, 72).map((t, i) => rec(t, 'G', i + 1));
  const D1 = dir.map((t, i) => rec(t, 'D', i + 1));
  const P1 = par.map((t, i) => rec(t, 'P', i + 1));
  const T1 = [rec('S' + String(S1.length).padStart(7, '0') + 'G' + String(G1.length).padStart(7, '0') + 'D' + String(D1.length).padStart(7, '0') + 'P' + String(P1.length).padStart(7, '0'), 'T', 1)];
  return [...S1, ...G1, ...D1, ...P1, ...T1].join('\n') + '\n';
}

// ------------------------------------------------------------------------------------------------ reading

function freeParams(text, pd, rd) {
  // split free-format parameters, keeping Hollerith strings whole
  const out = [];
  let i = 0, cur = '';
  while (i < text.length) {
    const ch = text[i];
    if (/[0-9]/.test(ch) && !cur.trim()) {
      let j = i; while (j < text.length && /[0-9]/.test(text[j])) j++;
      if (text[j] === 'H') { const n = +text.slice(i, j); out.push({ h: text.slice(j + 1, j + 1 + n) }); i = j + 1 + n; while (i < text.length && text[i] === ' ') i++; if (text[i] === pd || text[i] === rd) { if (text[i] === rd) return out; i++; } cur = ''; continue; }
    }
    if (ch === pd || ch === rd) { out.push(cur.trim()); cur = ''; if (ch === rd) return out; i++; continue; }
    cur += ch; i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const fnum = (s) => {
  if (typeof s !== 'string' || s === '') return 0;
  const v = +s.replace(/[Dd]/, 'E');
  if (!Number.isFinite(v)) fail('nurbs.err.iges_number');
  return v;
};

const UNITS = { 1: 25.4, 2: 1, 3: 25.4 * 12, 4: 1609344, 5: 1e6, 6: 1000, 7: 1e6, 8: 1e-3, 9: 1e-3, 10: 10, 11: 25.4e-6 };

/** readIges plus how each solid's topology was found: { doc, solids: [{ id, name, faces, topology: 'file' | 'derived' | 'none', … }] } (see the header) */
export function readIgesReport(text) { const out = { solids: [] }; out.doc = readIges(text, { _report: out }); return out; }

/** How far a file's fitted edge may lie from the exact curve of its two faces to be given it (as step.readStep): max(this, UPGRADE_REL × size). */
export const UPGRADE_TOL = 1e-5;
export const UPGRADE_REL = 1e-7;

export function readIges(text, { _report = null } = {}) {
  if (typeof text !== 'string') fail('nurbs.err.iges_not');
  if (text.length > MAX_BYTES) fail('nurbs.err.too_big');
  const lines = text.split(/\r?\n/).filter((l) => l.length >= 73);
  const sec = { S: [], G: [], D: [], P: [] };
  for (const l of lines) { const k = l[72]; if (sec[k]) sec[k].push(l.slice(0, 72)); }
  if (!sec.G.length || !sec.D.length) fail('nurbs.err.iges_not');
  const gtext = sec.G.join('');
  let pd = ',', rd = ';';
  if (/^1H./.test(gtext)) pd = gtext[2];
  const g0 = freeParams(gtext, pd, '\u0000');
  if (g0[1] && g0[1].h) rd = g0[1].h;
  const G = freeParams(gtext, pd, rd);
  const unitFlag = Math.round(fnum(typeof G[13] === 'string' ? G[13] : '2'));
  const scale = (UNITS[unitFlag] ?? 1) * (typeof G[12] === 'string' && G[12] ? 1 : 1);
  // every entity by its Directory Entry number first: a 144 points at its 128 and its 142s, which point at 126 / 102 curves
  const ents = new Map();
  const WANT = new Set([102, 126, 128, 142, 144, 186, 502, 504, 508, 510, 514]);
  for (let k = 0; k + 1 < sec.D.length; k += 2) {
    const a = sec.D[k], b = sec.D[k + 1];
    const type = +a.slice(0, 8), ptr = +a.slice(8, 16), cnt = +b.slice(24, 32), label = b.slice(56, 64).trim();
    if (!WANT.has(type)) continue;
    if (!(ptr >= 1) || !(cnt >= 1) || ptr - 1 + cnt > sec.P.length) fail('nurbs.err.iges_pointer');
    const body = sec.P.slice(ptr - 1, ptr - 1 + cnt).map((l) => l.slice(0, 64)).join('');
    const P = freeParams(body, pd, rd).map((x) => (typeof x === 'string' ? x : '0'));
    if (+P[0] !== type) fail('nurbs.err.iges_entity');
    ents.set(k + 1, { type, P, label });
  }
  const reader = (P) => {
    let at = 1;
    return (n) => { if (n < 0 || at + n > P.length || n > 5e6) fail('nurbs.err.iges_entity'); const o = P.slice(at, at + n).map(fnum); at += n; return o; };
  };
  const curveOf = (e, sc) => {
    const take = reader(e.P);
    const [K, M, , , poly] = take(6);
    if (!Number.isInteger(K) || !Number.isInteger(M) || K < 1 || M < 1) fail('nurbs.err.iges_entity');
    const knots = take(K + M + 2), w = take(K + 1), xyz = take(3 * (K + 1));
    const cvs = []; for (let i = 0; i <= K; i++) cvs.push([xyz[3 * i] * sc, xyz[3 * i + 1] * sc, xyz[3 * i + 2] * sc]);
    return C.cleanCurve({ deg: M, knots, cvs, w: poly === 1 ? null : w });
  };
  const surfaceOf = (e) => {
    const take = reader(e.P);
    const [K1, K2, M1, M2, , , poly] = take(9);
    if (![K1, K2, M1, M2].every((x) => Number.isInteger(x) && x >= 1)) fail('nurbs.err.iges_entity');
    if ((K1 + 1) * (K2 + 1) > 2e6) fail('nurbs.err.too_many', { max: 2e6 });
    const ku = take(K1 + M1 + 2), kv = take(K2 + M2 + 2), W = take((K1 + 1) * (K2 + 1)), X = take(3 * (K1 + 1) * (K2 + 1));
    const cvs = Array.from({ length: K1 + 1 }, () => new Array(K2 + 1)), w = Array.from({ length: K1 + 1 }, () => new Array(K2 + 1));
    let n = 0;
    for (let j = 0; j <= K2; j++) for (let i = 0; i <= K1; i++, n++) { cvs[i][j] = [X[3 * n] * scale, X[3 * n + 1] * scale, X[3 * n + 2] * scale]; w[i][j] = W[n]; }
    return S.cleanSurface({ degU: M1, degV: M2, knotsU: ku, knotsV: kv, cvs, w: poly === 1 ? null : w });
  };
  const used = new Set();
  const get = (de, types) => { const e = ents.get(de); if (!e || !types.includes(e.type)) fail('nurbs.err.iges_pointer'); used.add(de); return e; };
  /** Points of a (u, v) curve (126, or a 102 of 126s): parameter space is never scaled. A degree-1 curve gives its own corners. */
  const uvPoints = (de, depth = 0) => {
    const e = get(de, [126, 102]);
    if (e.type === 102) {
      if (depth > 2) fail('nurbs.err.iges_entity');
      const [n] = reader(e.P)(1);
      if (!Number.isInteger(n) || n < 1 || n > 10000) fail('nurbs.err.iges_entity');
      const out = [];
      for (const p of reader(e.P)(1 + n).slice(1)) out.push(...uvPoints(p, depth + 1));
      return out;
    }
    const c = curveOf(e, 1);
    if (c.deg === 1 && !c.w) return c.cvs.map((q) => [q[0], q[1]]);
    const [a, b] = C.domain(c), n = Math.min(1024, Math.max(32, c.cvs.length * 8));
    const out = [];
    for (let i = 0; i <= n; i++) { const q = C.point(c, a + (b - a) * i / n); out.push([q[0], q[1]]); }
    return out;
  };
  const modelPoints = (de, depth = 0) => {
    const e = get(de, [126, 102]);
    if (e.type === 102) {
      if (depth > 2) fail('nurbs.err.iges_entity');
      const [n] = reader(e.P)(1);
      if (!Number.isInteger(n) || n < 1 || n > 10000) fail('nurbs.err.iges_entity');
      return reader(e.P)(1 + n).slice(1).flatMap((p) => modelPoints(p, depth + 1));
    }
    const c = curveOf(e, scale);
    if (c.deg === 1 && !c.w) return c.cvs.slice();   // a polyline: its own points
    const [a, b] = C.domain(c), n = Math.min(1024, Math.max(32, c.cvs.length * 8));
    return Array.from({ length: n + 1 }, (_, i) => C.point(c, a + (b - a) * i / n));
  };
  /** One boundary (a 142) → a loop in the surface's (u, v) plane. */
  const loopOf = (de, s) => {
    const e = get(de, [142]);
    const [, , bp, cp] = reader(e.P)(5);
    if (cp > 0 && ents.has(cp)) used.add(cp);   // the model-space copy is the same loop: never a curve of its own
    if (bp > 0) return uvPoints(bp);
    if (!(cp > 0)) fail('nurbs.err.iges_entity');
    let uv0 = null;
    return modelPoints(cp).map((p) => { const r = S.closestPoint(s, p, uv0 ? { uv0 } : {}); uv0 = [r.u, r.v]; return uv0; });
  };
  let doc = D.newDoc();
  const label = (e) => (/^[A-Za-z0-9_.-]+$/.test(e.label) ? e.label : null);
  for (const [de, e] of ents) {
    if (e.type !== 144) continue;
    const [sp, n1, n2, po] = reader(e.P)(4);
    if (!Number.isInteger(n2) || n2 < 0 || n2 > T.MAX_LOOPS) fail('nurbs.err.iges_entity');
    const holesDe = reader(e.P)(4 + n2).slice(4);
    const se = get(sp, [128]);
    const s = surfaceOf(se);
    const trim = T.cleanTrim({ outer: n1 === 1 && po > 0 ? loopOf(po, s) : null, holes: holesDe.map((h) => loopOf(h, s)) }, s);
    used.add(de);
    const r = D.add(doc, 'surface', s, { id: label(e) });
    doc = trim ? D.setTrim(r.doc, r.id, trim) : r.doc;
  }
  // solids (0.9 SU.747c): each 186 -> its closed shell -> faces (over a 128) -> loops of edge uses -> edge lists -> curves; a loop is read as the
  // points of its edges in the order and direction of the uses, put on the surface (step.js trimFromLoops, as for STEP)
  const surfOfDe = new Map();
  let solidList = [];
  for (const [, e] of ents) {
    if (e.type !== 186) continue;
    const [shDe, sof] = reader(e.P)(2);
    const sh = get(shDe, [514]);
    const n = reader(sh.P)(1)[0];
    if (!Number.isInteger(n) || n < 1 || n > 1e6) fail('nurbs.err.iges_entity');
    const fl = reader(sh.P)(1 + 2 * n).slice(1);
    const faces = [];
    for (let i = 0; i < n; i++) {
      const fe = get(fl[2 * i], [510]);
      const [sd, nl, of] = reader(fe.P)(3);
      if (!Number.isInteger(nl) || nl < 1 || nl > T.MAX_LOOPS) fail('nurbs.err.iges_entity');
      const loopDe = reader(fe.P)(3 + nl).slice(3);
      let s = surfOfDe.get(sd);
      if (!s) { s = surfaceOf(get(sd, [128])); surfOfDe.set(sd, s); }
      const loopUses = [];
      const list = loopDe.map((ld, k) => {
        const le = get(ld, [508]), take = reader(le.P), [m] = take(1);
        if (!Number.isInteger(m) || m < 1 || m > 1e6) fail('nurbs.err.iges_entity');
        const uses = [];
        for (let j = 0; j < m; j++) {
          const [type, ed, ndx, flag, kk] = take(5);
          if (!Number.isInteger(kk) || kk < 0) fail('nurbs.err.iges_entity');
          take(2 * kk);
          if (type !== 0) continue;   // a pole (a vertex use): no curve
          const el = get(ed, [504]), tk = reader(el.P), [cnt] = tk(1);
          if (!Number.isInteger(ndx) || ndx < 1 || ndx > cnt) fail('nurbs.err.iges_pointer');
          uses.push({ key: ed + '/' + ndx, ed, ndx, curve: tk(5 * cnt)[5 * (ndx - 1)], flag });
        }
        // a loop on a closed surface walks its seam twice: it is read from the seam (the unwrapping into the patch starts on it)
        const seam = uses.findIndex((u, i) => uses.some((v, j) => j !== i && v.key === u.key));
        if (seam > 0) uses.push(...uses.splice(0, seam));
        if (uses.length) loopUses.push(uses);
        const pts3 = [];
        for (const u of uses) {
          let pts = modelPoints(u.curve);
          if (u.flag === 0) pts = pts.slice().reverse();
          for (const q of pts) if (!pts3.length || Math.hypot(q[0] - pts3.at(-1)[0], q[1] - pts3.at(-1)[1], q[2] - pts3.at(-1)[2]) > 1e-12) pts3.push(q);
        }
        return { pts3, reverse: false, outer: k === 0 && of === 1 };
      }).filter((l) => l.pts3.length >= 3);
      faces.push({ s, trim: trimFromLoops(s, list), de: sd + '/' + fe.label, flag: fl[2 * i + 1], loops: loopUses });
    }
    solidList.push({ label: label(e), name: e.label, faces, sof });
  }
  const sols = [];
  for (const b of solidList) {
    const ids = [];
    for (const f of b.faces) { const r = D.add(doc, 'surface', f.s, {}); doc = f.trim ? D.setTrim(r.doc, r.id, f.trim) : r.doc; ids.push(r.id); }
    if (ids.length) sols.push({ id: 'b' + (sols.length + 1), name: b.name || '', faces: ids, src: b });
  }
  // 0.12 KRN.1 phase 3: the file's own vertices, edges and loops as the solid's topology (the way step.readStep reads STEP's). An edge
  // is one 504 entry: its 126 from its start vertex to its end vertex; a loop's uses are the co-edges, turned round when the shell uses
  // the face against its surface's normal; a surface's own seam (an edge used both ways in one loop) is no edge. → { brep, … } or null.
  const fileTopology = (b, its) => {
    if (b.sof !== 1) return null;   // a shell used reversed by its 186: not written by us, left to the sewing
    const vlists = new Map(), elists = new Map(), vOf = new Map(), vertices = [], eOf = new Map(), edges = [], users = [];
    const vlist = (de) => {
      let l = vlists.get(de);
      if (!l) { const ve = get(de, [502]), [n] = reader(ve.P)(1); if (!Number.isInteger(n) || n < 1 || n > BR.MAX_VERTICES) fail('nurbs.err.iges_entity'); l = { n, xyz: reader(ve.P)(1 + 3 * n) }; vlists.set(de, l); }
      return l;
    };
    const vid = (de, ndx) => {
      const k = de + '/' + ndx;
      let i = vOf.get(k);
      if (i === undefined) {
        const l = vlist(de);
        if (!Number.isInteger(ndx) || ndx < 1 || ndx > l.n || vertices.length >= BR.MAX_VERTICES) fail('nurbs.err.iges_pointer');
        i = vertices.length; vertices.push([l.xyz[3 * ndx - 2] * scale, l.xyz[3 * ndx - 1] * scale, l.xyz[3 * ndx] * scale]); vOf.set(k, i);
      }
      return i;
    };
    const elist = (de) => {
      let l = elists.get(de);
      if (!l) { const ee = get(de, [504]), tk = reader(ee.P), [cnt] = tk(1); if (!Number.isInteger(cnt) || cnt < 1 || cnt > BR.MAX_EDGES) fail('nurbs.err.iges_entity'); l = { cnt, a: tk(5 * cnt) }; elists.set(de, l); }
      return l;
    };
    const edgeOf = (u) => {
      let ed = eOf.get(u.key);
      if (ed) return ed;
      const l = elist(u.ed), o = 5 * (u.ndx - 1);
      if (edges.length >= BR.MAX_EDGES) fail('nurbs.err.too_many', { max: BR.MAX_EDGES });
      const cv = curveOf(get(l.a[o], [126]), scale), a = vid(l.a[o + 1], l.a[o + 2]), z = vid(l.a[o + 3], l.a[o + 4]);
      // the curve runs from the start vertex to the end vertex; one written the other way round is taken as it lies
      const [da, db] = C.domain(cv), fwd = V.dist(C.point(cv, da), vertices[a]) <= V.dist(C.point(cv, db), vertices[a]);
      ed = { i: edges.length, c: AN.bsplineCurve(cv, 0), t: [da, db], v: fwd ? [a, z] : [z, a], rev: !fwd, soft: true };
      edges.push(ed); users.push([]); eOf.set(u.key, ed);
      return ed;
    };
    const faces = [], surfaces = [];
    for (let k = 0; k < its.length; k++) {
      const f = b.faces[k], s = its[k].surface;
      if (f.flag !== 0 && f.flag !== 1) return null;
      const g = AN.recognise(s), rec = g.rec && g.map ? g.rec : { kind: 'nurbs' }, loops = [];
      for (const uses of f.loops) {
        let ces = [];
        for (const u of uses) { if (u.flag !== 0 && u.flag !== 1) return null; const ed = edgeOf(u); ces.push((ed.i + 1) * ((u.flag === 1) !== ed.rev ? 1 : -1)); }
        if (f.flag === 0) ces = ces.reverse().map((x) => -x);
        const all = new Set(ces);
        ces = ces.filter((x) => !all.has(-x));   // the surface's own seam
        for (const part of BR.splitLoops(ces, edges)) { loops.push(part); for (const x of part) users[Math.abs(x) - 1].push(k); }
      }
      // which way is out: along the 128's own normal when the shell uses the face as it is; the topology says it about the record's
      let out = f.flag === 1 ? 1 : -1;
      if (rec.kind !== 'nurbs') { const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), u = ua + (ub - ua) * 0.37, v = va + (vb - va) * 0.41; if (V.dot(S.normal(s, u, v), AN.normalAt(rec, S.point(s, u, v))) < 0) out = -out; }
      surfaces.push(rec); faces.push({ s: k, out, loops });
    }
    let size = 0;
    for (const it of its) size = Math.max(size, S.size(it.surface));
    let upgraded = 0, upgradeOff = 0;
    for (const ed of edges) {
      if (users[ed.i].length !== 2) continue;
      const [fa, fb] = users[ed.i], ra = surfaces[fa], rb = surfaces[fb], cv = ed.c.curve, [da, db] = C.domain(cv);
      // points of the file's curve: a polyline's own corners (they are the points its writer put on the edge), else 25 along it
      let pts;
      if (cv.deg === 1 && !cv.w) { const n = cv.cvs.length - 1, m = Math.min(n, 96); pts = Array.from({ length: m + 1 }, (_, i) => cv.cvs[Math.round(n * i / m)]); }
      else pts = Array.from({ length: 25 }, (_, i) => C.point(cv, da + (db - da) * i / 24));
      const x = ra.kind !== 'nurbs' && rb.kind !== 'nurbs' && fa !== fb ? BR.exactEdge(ra, rb, pts, 1e-9 * size, Math.max(UPGRADE_TOL, UPGRADE_REL * size)) : null;
      if (!x) {
        // kept as the file's curve, marked fitted: its measured distance from its two faces
        let dev = 0;
        for (const p of pts) for (const fk of [fa, fb]) dev = Math.max(dev, surfaces[fk].kind === 'nurbs' ? S.closestPoint(its[fk].surface, p).d : AN.sdist(surfaces[fk], p));
        ed.c = AN.bsplineCurve(cv, dev);
        continue;
      }
      // the exact curve's own direction may be the other way: the co-edges follow
      if (x.rev) { ed.v = [ed.v[1], ed.v[0]]; for (const fk of [fa, fb]) faces[fk].loops = faces[fk].loops.map((L) => L.map((ce) => (Math.abs(ce) - 1 === ed.i ? -ce : ce))); }
      // its range ends at the file's own vertices (their parameters on it; the check below holds them to the curve)
      const per = AN.period(x.c), near = (p, t) => { let q = AN.cparam(x.c, p); if (per) q += per * Math.round((t - q) / per); return q; };
      let t = ed.v[0] === ed.v[1] && per ? [near(vertices[ed.v[0]], x.t[0]), 0] : [near(vertices[ed.v[0]], x.t[0]), near(vertices[ed.v[1]], x.t[1])];
      if (ed.v[0] === ed.v[1] && per) t[1] = t[0] + per;
      if (!(t[1] > t[0])) t = x.t;
      ed.c = x.c; ed.t = t; upgraded++; upgradeOff = Math.max(upgradeOff, x.off);
    }
    const used = new Set(faces.flatMap((f) => f.loops.flat().map((ce) => Math.abs(ce) - 1))), emap = new Map(), vmap = new Map(), E2 = [], V2 = [];
    const vnew = (v) => { if (!vmap.has(v)) { vmap.set(v, V2.length); V2.push(vertices[v]); } return vmap.get(v); };
    edges.forEach((ed) => { if (!used.has(ed.i)) return; emap.set(ed.i, E2.length); E2.push({ c: ed.c, t: ed.t, v: [vnew(ed.v[0]), vnew(ed.v[1])] }); });
    for (const f of faces) f.loops = f.loops.map((L) => L.map((ce) => (emap.get(Math.abs(ce) - 1) + 1) * Math.sign(ce)));
    const brep = BR.cleanBrep(JSON.parse(JSON.stringify(BR.withSig({ v: 1, surfaces, vertices: V2, edges: E2, faces }, its))), its);
    return brep ? { brep, upgraded, upgradeOff } : null;
  };
  if (sols.length) {
    const taken = new Set(doc.items.map((i) => i.id));
    for (const b of sols) { let n = 1; while (taken.has('b' + n)) n++; b.id = 'b' + n; taken.add(b.id); }
    doc = D.cleanDoc({ ...doc, solids: sols.map(({ id, name, faces }) => ({ id, name, faces })) });
    for (const b of sols) {
      const now = SO.solid(doc, b.id), info = { id: b.id, name: b.name, faces: b.faces.length, topology: 'none', curves: null };
      if (_report) _report.solids.push(info);
      if (!now || now.faces.length !== b.faces.length) continue;
      const its = now.faces.map((f) => doc.items.find((i) => i.id === f));
      // phase 3: the file's own topology, when it holds as the topology of these faces
      let ft = null;
      try { ft = fileTopology(b.src, its); if (!ft) info.fileWhy = 'invalid'; } catch (e) { if (!(e instanceof AN.Refuse) && !(e && e.code)) throw e; info.fileWhy = e.code || e.why || 'error'; }
      // phase 2 (as before): topology found from the faces by sewing — exact edge curves between analytic faces, fitted ones elsewhere.
      // Taken when the file's own does not hold, or leaves an edge fitted that the sewing gives its exact curve (a file with polyline
      // edges, an edge that is off its faces' intersection): such a file is not trusted over its surfaces.
      let dv = null;
      if (!ft || BR.notAnalytic(ft.brep)) { try { const r = SO.deriveTopology(doc, b.id); if (r.report && r.report.ok) dv = r.doc; } catch (e) { if (!(e && e.code)) throw e; } }
      if (dv && (!ft || !BR.notAnalytic(SO.solid(dv, b.id).brep))) {
        if (ft) info.fileWhy = 'edge_off_faces';
        doc = dv; info.topology = 'derived';
      } else if (ft) {
        let brep = ft.brep;
        info.topology = 'file'; info.upgraded = ft.upgraded; info.upgradeOff = ft.upgradeOff; info.relaid = false;
        // every face analytic: the faces are laid out again from the topology (exact patches of the same surfaces; polygon trims
        // sampled from the shared edges, which a loop round a cylinder without a seam edge does not give by projection)
        if (!brep.surfaces.some((r) => r.kind === 'nurbs')) {
          try {
            const laid = BR.toFaces(brep, { tol: SO.TOL });
            const fresh = new Map(its.map((it, k) => { const o = { ...it, surface: laid.items[k].surface }; delete o.trim; if (laid.items[k].trim) o.trim = laid.items[k].trim; return [it.id, o]; }));
            brep = { ...BR.withSig(laid.brep, its.map((it) => fresh.get(it.id))), tol: SO.TOL };
            doc = { ...doc, items: doc.items.map((it) => fresh.get(it.id) || it) };
            info.relaid = true;
          } catch (e) { if (!(e instanceof AN.Refuse) && !(e && e.code)) throw e; }
        }
        doc = { ...doc, solids: doc.solids.map((x) => (x.id === b.id ? { ...x, brep } : x)) };
      }
      const got = SO.solid(doc, b.id).brep;
      if (got) { info.edges = got.edges.length; info.fittedEdges = got.edges.filter((e) => e.c.kind === 'bspline').length; info.fitDev = got.edges.reduce((m, e) => (e.c.kind === 'bspline' ? Math.max(m, e.c.dev || 0) : m), 0); info.curves = info.fittedEdges ? 'fitted' : 'exact'; }
    }
  }
  for (const [de, e] of ents) {
    if (used.has(de) || (e.type !== 126 && e.type !== 128)) continue;
    if (e.type === 126) doc = D.add(doc, 'curve', curveOf(e, scale), { id: label(e) }).doc;
    else doc = D.add(doc, 'surface', surfaceOf(e), { id: label(e) }).doc;
  }
  if (!doc.items.length) fail('nurbs.err.iges_empty');
  return doc;
}
