/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors and labels are codes and keys (the app words them). */
/**
 * tools.js — cc-nurbs (0.8 SU.747b, session `nurbs`): the commands a host's Surfaces tools and panel call, as pure functions on
 * a patch set (doc.js). DOM-free: ModelCraft and PartCraft draw the buttons, pick the curves and edges, keep undo (one command =
 * one snapshot of the doc) and show the words for the keys; the geometry and the numbers come from here, so both apps behave the
 * same. Mount lines and their tests go to each app's owner by inbox (docs/0.8-sessions/nurbs.md § Inbox requests).
 *
 *   COMMANDS: { [id]: { label: lang key, needs: [{ kind: 'curve' | 'surface' | 'edge' | 'end' | 'points', n }], options } }
 *   run(doc, id, args) → { doc, ids (new items), report, problems } — never changes `doc`; throws NurbsError on bad input
 *   panel(doc, { tol }) → rows for the Surfaces panel: one per item (kind, degree, control points, knots, rational) and one per
 *     measured edge ({ a, edgeA, b, edgeB, want, got, gap, angle, dk }) — the continuity table — plus the problems for the shell
 *   curve.edges (MW.259): plain curves from the borders of picked surfaces and from env.edges (a host's body edges and faces)
 *   curve.rebuild (MW.259): method 'count' (that many control points) or 'tolerance' (the fewest within tol); report.rebuild
 *   pick(doc, ref) → the geometry a reference names: 's3', 's3.u1' (an edge), 'c2.end'
 *   solid.fillet_edges: several edges at once (pairs of faces picked in turn; blend.js filletEdges, spherical corners where three meet)
 *   solid.fillet / solid.thicken (0.9 SU.747c, blend.js): a rolling-ball fillet between two faces of one solid (radius2 > 0: the radius
 *     changes linearly along the edge; MW.413: points [{ t, radius }] + law 'smooth' | 'linear' = radii at places along the edge, width = a
 *     constant chord between the touch points; fillet_edges also takes perEdge [{ points, law, width }]), a surface thickened into a solid (flip: against the surface normal)
 *   run(doc, id, args, env) — env.manifold = the mesh engine (manifold-3d) the solid Booleans need (0.9 DC.54, solid.js); a command
 *     that needs one says `engine: 'manifold'`; `more: kind` = it takes any number of extra picks of that kind (none = all of them)
 *
 * Arguments use item ids: { curves: ['c1', 'c2'] }, { surface: 's1', edge: 'u1', target: 's2', targetEdge: 'v0' }, …
 */
import * as C from './curve.js';
import * as V from './vec.js';
import * as F from './fit.js';
import * as S from './surface.js';
import * as K from './construct.js';
import * as M from './match.js';
import * as G from './continuity.js';   // MW.348
import * as D from './doc.js';
import * as TR from './trim.js';
import * as B from './solid.js';
import * as RV from './reverse.js';
import * as BL from './blend.js';
import * as CG from './cage.js';
import * as TW from './tween.js';   // DC.131
import * as LE from './loftends.js';   // MW.408
import * as PJ from './project.js';   // MW.409
import * as UN from './unroll.js';   // MW.285
import * as AN from './analysis.js';   // MW.349
import * as FM from './formula.js';   // MW.424

const { fail } = C;

export const COMMANDS = Object.freeze({
  'curve.points': { label: 'nurbs.cmd.curve_points', needs: [{ kind: 'points', n: 2 }], options: { degree: 3 } },
  'curve.formula': { label: 'nurbs.cmd.curve_formula', needs: [], options: { x: '20*cos(t)', y: '20*sin(t)', z: '2*t + 0.05*t^2', t0: '0', t1: '6*pi', names: '', tol: 0.01 } },   // MW.424
  'curve.cvs': { label: 'nurbs.cmd.curve_cvs', needs: [{ kind: 'points', n: 2 }], options: { degree: 3 } },
  'curve.insertKnot': { label: 'nurbs.cmd.insert_knot', needs: [{ kind: 'curve', n: 1 }], options: { at: 0.5, times: 1 } },
  'curve.removeKnot': { label: 'nurbs.cmd.remove_knot', needs: [{ kind: 'curve', n: 1 }], options: { at: 0.5, tol: 0.01 } },
  'curve.elevate': { label: 'nurbs.cmd.elevate', needs: [{ kind: 'curve', n: 1 }], options: { by: 1 } },
  'curve.reduce': { label: 'nurbs.cmd.reduce', needs: [{ kind: 'curve', n: 1 }], options: { tol: 0.01 } },
  // MW.259: by a count of control points, or the fewest that stay within a tolerance
  'curve.rebuild': { label: 'nurbs.cmd.rebuild', needs: [{ kind: 'curve', n: 1 }], options: { method: 'count', count: 8, tol: 0.05, degree: 3 } },
  // MW.259: plain curves from the border of picked surfaces and (env.edges, a host with solid bodies) from edges and faces of a body
  'curve.edges': { label: 'nurbs.cmd.curve_edges', needs: [], more: 'surface', options: { holes: false, tol: 0.01 } },
  // 0.14 MW.409: a curve onto a surface, along a direction (along = x | y | z | -x | -y | -z | view | typed; dir is the typed one) or by the nearest point
  'curve.project': { label: 'nurbs.cmd.curve_project', needs: [{ kind: 'curve', n: 1 }, { kind: 'surface', n: 1 }], options: { along: '-z', dir: [0, 0, -1], both: false, tol: 0.01 } },
  'curve.pull': { label: 'nurbs.cmd.curve_pull', needs: [{ kind: 'curve', n: 1 }, { kind: 'surface', n: 1 }], options: { tol: 0.01 } },
  'curve.match': { label: 'nurbs.cmd.match_curve', needs: [{ kind: 'end', n: 2 }], options: { continuity: 'G2' } },
  'curve.blend': { label: 'nurbs.cmd.blend_curve', needs: [{ kind: 'end', n: 2 }], options: { continuity: 'G2', continuityB: 'same', bulge: [1, 1] } },   // MW.421: G0–G4, per end ('same' = as the first end)
  'curve.tween': { label: 'nurbs.cmd.curve_tween', needs: [{ kind: 'curve', n: 2 }], options: { copies: 3, match: 'param', refit: false, tol: 0.01 } },   // DC.131
  'curve.join': { label: 'nurbs.cmd.join', needs: [{ kind: 'curve', n: 2 }], options: { tol: 0.01 } },
  'curve.split': { label: 'nurbs.cmd.split', needs: [{ kind: 'curve', n: 1 }], options: { at: 0.5 } },
  'surface.loft': { label: 'nurbs.cmd.loft', needs: [{ kind: 'curve', n: 2 }], options: { degree: 3, startKind: 'free', startDir: [0, 0, 1], startStrength: 1, endKind: 'free', endDir: [0, 0, 1], endStrength: 1 } },   // 0.14 MW.408: end conditions
  'surface.ruled': { label: 'nurbs.cmd.ruled', needs: [{ kind: 'curve', n: 2 }], options: {} },
  'surface.extrude': { label: 'nurbs.cmd.extrude', needs: [{ kind: 'curve', n: 1 }], options: { dir: [0, 0, 10] } },
  'surface.revolve': { label: 'nurbs.cmd.revolve', needs: [{ kind: 'curve', n: 1 }], options: { origin: [0, 0, 0], axis: [0, 0, 1], angle: 360 } },
  'surface.sweep1': { label: 'nurbs.cmd.sweep1', needs: [{ kind: 'curve', n: 2 }], options: { tol: 0.01, frame: 'rmf' } },
  'surface.sweep2': { label: 'nurbs.cmd.sweep2', needs: [{ kind: 'curve', n: 3 }], options: { tol: 0.01, keepHeight: false } },
  'surface.network': { label: 'nurbs.cmd.network', needs: [{ kind: 'curve', n: 4 }], options: { tol: 0.01 } },
  // MW.348: continuity1..4 = what each boundary curve (in picking order) should reach, G0 | G1 | G2; `continuity` may also be a list of four; `neighbours` = [{ surface, edge } | null] x4
  'surface.coons': { label: 'nurbs.cmd.coons', needs: [{ kind: 'curve', n: 4 }], options: { continuity1: 'G0', continuity2: 'G0', continuity3: 'G0', continuity4: 'G0' } },
  'surface.match': { label: 'nurbs.cmd.match_surface', needs: [{ kind: 'edge', n: 2 }], options: { continuity: 'G1' } },
  'surface.blend': { label: 'nurbs.cmd.blend_surface', needs: [{ kind: 'edge', n: 2 }], options: { continuity: 'G1', bulge: [1, 1] } },
  'surface.offset': { label: 'nurbs.cmd.offset', needs: [{ kind: 'surface', n: 1 }], options: { distance: 1, tol: 0.01 } },
  'surface.extend': { label: 'nurbs.cmd.extend', needs: [{ kind: 'edge', n: 1 }], options: { length: 5 } },
  'surface.rebuild': { label: 'nurbs.cmd.rebuild_surface', needs: [{ kind: 'surface', n: 1 }], options: { nu: 8, nv: 8, du: 3, dv: 3 } },
  'surface.insertKnot': { label: 'nurbs.cmd.insert_knot', needs: [{ kind: 'surface', n: 1 }], options: { dir: 'u', at: 0.5, times: 1 } },
  'surface.elevate': { label: 'nurbs.cmd.elevate', needs: [{ kind: 'surface', n: 1 }], options: { dir: 'u', by: 1 } },
  // trimmed surfaces (0.8 DC.54 S2): the patch keeps its shape; the part shown is cut by loops in its (u, v) plane
  'surface.trimCurve': { label: 'nurbs.cmd.trim_curve', needs: [{ kind: 'surface', n: 1 }, { kind: 'curve', n: 1 }], options: { hole: false, tol: 0.1 } },
  'surface.trimRect': { label: 'nurbs.cmd.trim_rect', needs: [{ kind: 'surface', n: 1 }], options: { u0: 0.25, u1: 0.75, v0: 0.25, v1: 0.75, hole: false } },
  'surface.trimCircle': { label: 'nurbs.cmd.trim_circle', needs: [{ kind: 'surface', n: 1 }], options: { u: 0.5, v: 0.5, r: 0.25, hole: true } },
  // 0.13 ORS4.37: turn the surface's normal round (the parametrisation runs the other way along u: the same shape, the other side is the front)
  'surface.reverseNormal': { label: 'nurbs.cmd.reverse_normal', needs: [{ kind: 'surface', n: 1 }], options: {} },
  // 0.13 MW.41: a flat face from closed flat curves (outer curves start faces, curves inside are holes), trim.js planarFill
  'surface.planar': { label: 'nurbs.cmd.planar', needs: [{ kind: 'curve', n: 1 }], more: 'curve', options: { tol: 0.01 } },
  // 0.13 MW.118: keep the curve of a surface at a typed place as a curve of its own (dir 'u' = a curve that RUNS along u, i.e. v is fixed)
  'surface.isocurve': { label: 'nurbs.cmd.isocurve', needs: [{ kind: 'surface', n: 1 }], options: { dir: 'u', at: 0.5, count: 1, ends: false } },
  // 0.14 MW.285: a developable surface laid flat at true size beside the model (extra picks: curves on the surface, carried along); wrapBack is the way back
  'surface.unroll': { label: 'nurbs.cmd.unroll', needs: [{ kind: 'surface', n: 1 }], more: 'curve', options: { spacing: 10, approx: false, maxStretch: 0.01, tol: 0.01 } },
  'surface.wrapBack': { label: 'nurbs.cmd.wrap_back', needs: [{ kind: 'surface', n: 1 }], more: 'curve', options: { approx: false, maxStretch: 0.01, tol: 0.01 } },
  // 0.14 MW.349: the control net as a table, a check of it (doubled points, kinks, spare knots), and removing the spare knots (one step). The net is that of the whole untrimmed surface.
  'surface.net': { label: 'nurbs.cmd.net', needs: [{ kind: 'surface', n: 1 }], options: {} },
  'surface.net_check': { label: 'nurbs.cmd.net_check', needs: [{ kind: 'surface', n: 1 }], options: { tol: 0.001, factor: 5, minAngle: 2 } },
  'surface.remove_spare_knots': { label: 'nurbs.cmd.remove_spare_knots', needs: [{ kind: 'surface', n: 1 }], options: { tol: 0.001 } },
  'surface.untrim': { label: 'nurbs.cmd.untrim', needs: [{ kind: 'surface', n: 1 }], options: {} },
  // solids bounded by the surfaces, and Booleans on them (0.9 DC.54, solid.js): primitives, a solid from closing faces, union / subtract / intersect
  'solid.box': { label: 'nurbs.cmd.solid_box', needs: [], options: { corner: [0, 0, 0], size: [100, 60, 40] } },
  'solid.cylinder': { label: 'nurbs.cmd.solid_cylinder', needs: [], options: { base: [0, 0, 0], axis: [0, 0, 1], radius: 20, height: 50 } },
  'solid.sphere': { label: 'nurbs.cmd.solid_sphere', needs: [], options: { center: [0, 0, 0], radius: 25 } },
  'solid.make': { label: 'nurbs.cmd.solid_make', needs: [], more: 'surface', options: { tol: B.TOL } },
  'solid.union': { label: 'nurbs.cmd.solid_union', needs: [{ kind: 'solid', n: 2 }], engine: 'manifold', options: { tol: B.TOL, keep: false } },
  'solid.subtract': { label: 'nurbs.cmd.solid_subtract', needs: [{ kind: 'solid', n: 2 }], engine: 'manifold', options: { tol: B.TOL, keep: false } },
  'solid.intersect': { label: 'nurbs.cmd.solid_intersect', needs: [{ kind: 'solid', n: 2 }], engine: 'manifold', options: { tol: B.TOL, keep: false } },
  // fillets and thickening (0.9 SU.747c, blend.js)
  'solid.fillet': { label: 'nurbs.cmd.solid_fillet', needs: [{ kind: 'surface', n: 2 }], engine: 'manifold', options: { radius: 5, radius2: 0, section: 'circular', rho: 0.5, distance2: 0, points: null, law: 'smooth', width: 0, tol: B.TOL } },
  'solid.fillet_edges': { label: 'nurbs.cmd.solid_fillet_edges', needs: [], more: 'surface', engine: 'manifold', options: { radius: 5, radius2: 0, section: 'circular', rho: 0.5, distance2: 0, points: null, law: 'smooth', width: 0, perEdge: null, corners: true, tol: B.TOL } },
  'solid.thicken': { label: 'nurbs.cmd.solid_thicken', needs: [{ kind: 'surface', n: 1 }], options: { thickness: 2, flip: false, tol: B.TOL } },
  // reverse engineering (0.9 SU.1082, reverse.js): env.scan = the scan mesh { positions (mm), indices }; scan.solid sews every shown face not in a solid
  'scan.fit': { label: 'nurbs.cmd.scan_fit', needs: [], scan: true, options: { tol: 0.2, minShare: 0.01, maxPatches: 48 } },
  'scan.solid': { label: 'nurbs.cmd.scan_solid', needs: [], options: { gap: 0.5 } },
  // SubD cages that are exact NURBS (0.9 D9.8, cage.js): env.cage = { verts (mm), quads } of the selected mesh; one surface per regular quad
  'cage.surfaces': { label: 'nurbs.cmd.cage_surfaces', needs: [], cage: true, options: {} },
  'solid.ungroup': { label: 'nurbs.cmd.solid_ungroup', needs: [{ kind: 'solid', n: 1 }], options: {} },
});

const geo = (doc, id, kind) => {
  const it = D.item(doc, id);
  if (!it || (kind && it.kind !== kind)) fail('nurbs.err.no_item', { id });
  return it[it.kind];
};

export function pick(doc, ref) {
  const [id, sub] = String(ref).split('.');
  const it = D.item(doc, id);
  if (!it) fail('nurbs.err.no_item', { id });
  if (!sub) return it[it.kind];
  if (it.kind === 'surface') return S.edgeCurve(it.surface, sub);
  const e = C.endsOf(it.curve);
  if (sub === 'start' || sub === 'end') return e[sub];
  fail('nurbs.err.edge');
}

const addNew = (doc, kind, g, name) => { const r = D.add(doc, kind, g, { name }); return [r.doc, r.id]; };
const replaced = (doc, id, g) => D.replace(doc, id, g);

// MW.413: the Size choice (radius | points | width); without it, whatever was given is used
const usePts = (o) => Array.isArray(o.points) && o.points.length > 0 && (o.size == null || o.size === 'points');
const useWidth = (o) => o.width > 0 && (o.size == null || o.size === 'width');

// MW.348: Patch with a continuity for each of its four boundary curves (picking order = v0, v1, u0, u1 of the Coons surface).
// Each edge above G0 is matched to the neighbour found on it (given, or the document surface edge lying on the boundary), the
// opposite pair first; every match is the one matchSurface does and is kept as a link. The measured table is the result.
const COONS_EDGES = ['v0', 'v1', 'u0', 'u1'];
function patchMatch(doc, out, id, want, given) {
  let surf = D.item(out, id).surface;
  const rank = (w) => +String(w).slice(1);
  const rows = COONS_EDGES.map((edge, i) => ({ index: i + 1, edge, want: want[i], neighbour: null, got: null }));
  const near = (c, d) => { let m = 0; const [a, b] = C.domain(c); for (let k = 0; k <= 8; k++) m = Math.max(m, C.closestParam(d, C.point(c, a + (b - a) * k / 8)).d); return m; };
  const tol = G.TOL.g0;
  rows.forEach((r, i) => {
    if (r.want === 'G0') return;
    const g = given && given[i];
    if (g && g.surface && g.edge) { r.neighbour = { surface: g.surface, edge: g.edge }; return; }
    const mine = S.edgeCurve(surf, r.edge);
    for (const it of D.surfaces(out)) {
      if (it.id === id) continue;
      for (const e of S.EDGES) { const c = S.edgeCurve(it.surface, e); if (near(mine, c) <= tol && near(c, mine) <= tol) { r.neighbour = { surface: it.id, edge: e }; break; } }
      if (r.neighbour) break;
    }
  });
  // Matching one edge moves the control points next to the corners, which the perpendicular pair shares: the second pair
  // keeps the corner control points the first pair left (matchSurface keepEnds), so the first pair stays on its neighbours.
  const asked = rows.filter((r) => r.neighbour && D.item(out, r.neighbour.surface));
  const done = new Set();
  for (const r of asked) {
    const across = [...done].some((e) => e[0] !== r.edge[0]);
    surf = M.matchSurface(surf, r.edge, D.item(out, r.neighbour.surface).surface, r.neighbour.edge, { continuity: r.want, keepEnds: across }).surface;
    done.add(r.edge);
  }
  for (const r of asked) out = D.link(D.replace(out, id, surf), id, r.edge, r.neighbour.surface, r.neighbour.edge, r.want);
  for (const r of rows) {
    if (!r.neighbour) { r.got = 'G0'; r.note = r.want === 'G0' ? null : 'no_neighbour'; continue; }
    const m = G.surfaceEdge(surf, r.edge, D.item(out, r.neighbour.surface).surface, r.neighbour.edge);
    Object.assign(r, { got: m.cls, gap: m.gap, angle: m.angle, dk: m.dk.max, rel: m.rel });
    if (rank(m.cls === 'none' ? 'G0' : m.cls) < rank(r.want)) r.note = 'short';
  }
  return { doc: out, edges: rows };
}

export function run(doc, id, args = {}, env = {}) {
  const cmd = COMMANDS[id];
  if (!cmd) fail('nurbs.err.no_command', { id });
  const o = { ...cmd.options, ...args };
  let out = doc, ids = [], report = null;
  const curves = (n) => { const list = (o.curves || []).map((c) => geo(doc, c, 'curve')); if (list.length < n) fail('nurbs.err.need', { kind: 'curve', n }); return list; };
  switch (id) {
    case 'curve.points': { const c = F.interpolate(o.points, o.degree); [out, ids[0]] = addNew(doc, 'curve', c, o.name); break; }
    case 'curve.formula': {   // MW.424: o.curve = an item made this way: it is rebuilt in place (its formulas are kept on the item)
      const f = { x: o.x, y: o.y, z: o.z, t0: o.t0, t1: o.t1, names: o.names, tol: o.tol };
      const r = FM.curveFromFormulas(f);
      const keep = FM.cleanFormula({ ...f, names: typeof o.names === 'string' ? o.names : Object.entries(o.names || {}).map(([k, v]) => k + ' = ' + v).join('; '), tol: Number(o.tol) });
      let id;
      if (o.curve && D.item(doc, o.curve) && D.item(doc, o.curve).kind === 'curve') { out = replaced(doc, o.curve, r.curve); id = o.curve; }
      else [out, id] = addNew(doc, 'curve', r.curve, o.name);
      out = { ...out, items: out.items.map((i) => (i.id === id ? { ...i, formula: keep } : i)) };
      ids[0] = id; report = r.report; break;
    }
    case 'curve.cvs': {
      const deg = Math.min(o.degree, o.points.length - 1);
      const c = { deg, knots: (o.knots || null) ?? clamped(o.points.length, deg), cvs: o.points, w: o.weights || null };
      [out, ids[0]] = addNew(doc, 'curve', c, o.name); break;
    }
    case 'curve.insertKnot': { const [c] = curves(1); out = replaced(doc, o.curves[0], C.insertKnot(c, at(c, o.at), o.times)); break; }
    case 'curve.removeKnot': { const [c] = curves(1); const r = C.removeKnot(c, at(c, o.at), 1, o.tol); out = replaced(doc, o.curves[0], r.curve); report = { removed: r.removed }; break; }
    case 'curve.elevate': { const [c] = curves(1); out = replaced(doc, o.curves[0], C.elevate(c, o.by)); break; }
    case 'curve.reduce': { const [c] = curves(1); const r = C.reduce(c, o.tol); if (!r) fail('nurbs.err.reduce', { tol: o.tol }); out = replaced(doc, o.curves[0], r.curve); report = { error: r.error }; break; }
    case 'curve.rebuild': {
      const [c] = curves(1), was = c.cvs.length;
      let curve, dev;
      if (o.method === 'tolerance') {
        const r = F.rebuildToTolerance(c, o.tol, { degree: o.degree });
        if (!r) fail('nurbs.err.rebuild_tol', { tol: o.tol, was });
        curve = r.curve; dev = r.maxDeviation;
      } else { const r = F.rebuild(c, o.count, o.degree); curve = r.curve; dev = r.deviation.max; }
      out = replaced(doc, o.curves[0], curve); report = { rebuild: { points: curve.cvs.length, was, deviation: dev, tol: o.method === 'tolerance' ? o.tol : null } }; break;
    }
    case 'curve.edges': {
      const r = edgeCurves(doc, o, env.edges || null);
      out = r.doc; ids = r.ids; report = { edges: r.report }; break;
    }
    case 'curve.project': case 'curve.pull': {
      const pull = id === 'curve.pull', names = { on: '{curve} on {surface}', ...(env.names || {}) };
      const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], '-x': [-1, 0, 0], '-y': [0, -1, 0], '-z': [0, 0, -1] };
      let dir = null;
      if (!pull) {
        dir = o.along === 'typed' ? o.dir : o.along === 'view' ? env.view : AX[o.along];
        if (!Array.isArray(dir) || dir.length !== 3 || !dir.every(Number.isFinite) || !(V.len(dir) > 0)) fail(o.along === 'view' ? 'nurbs.err.project_view' : 'nurbs.err.project_dir');
      }
      const cs = (o.curves || []).slice(), ss = (o.surfaces || []).slice();
      if (!cs.length) fail('nurbs.err.need', { kind: 'curve', n: 1 });
      if (!ss.length) fail('nurbs.err.need', { kind: 'surface', n: 1 });
      out = doc; ids = [];
      let worst = 0, silhouette = false, missed = 0;
      for (const cid of cs) for (const sid of ss) {
        const c = geo(doc, cid, 'curve'), surf = geo(doc, sid, 'surface'), si = D.item(doc, sid), ci = D.item(doc, cid);
        const r = pull ? PJ.pullCurve(c, surf, si.trim || null, { tol: o.tol }) : PJ.projectCurve(c, surf, si.trim || null, { dir, tol: o.tol, both: !!o.both });
        silhouette = silhouette || r.silhouette;
        if (!r.pieces.length) { missed++; continue; }
        r.pieces.forEach((pc, i) => {
          const base = names.on.replace('{curve}', ci.name || ci.id).replace('{surface}', si.name || si.id);
          const x = D.add(out, 'curve', pc.curve, { name: base + (r.pieces.length > 1 ? ' ' + (i + 1) : '') }); out = x.doc; ids.push(x.id);
          worst = Math.max(worst, pc.deviation);
        });
      }
      if (!ids.length) fail(silhouette ? 'nurbs.err.project_silhouette' : 'nurbs.err.project_miss');
      report = { project: { pull, pieces: ids.length, deviation: worst, tol: o.tol, silhouette, missed } }; break;
    }
    case 'curve.match': { const r = M.matchCurve(geo(doc, o.curve, 'curve'), o.end, geo(doc, o.target, 'curve'), o.targetEnd, { continuity: o.continuity }); out = replaced(doc, o.curve, r.curve); report = r.report; break; }
    case 'curve.blend': { const r = M.blendCurve(geo(doc, o.a, 'curve'), o.endA, geo(doc, o.b, 'curve'), o.endB, { continuity: o.continuityB && o.continuityB !== 'same' ? [o.continuity, o.continuityB] : o.continuity, bulge: o.bulge }); [out, ids[0]] = addNew(doc, 'curve', r.curve, o.name); report = r.report; break; }
    case 'curve.tween': {   // DC.131: count new curves between the two picked ones (both stay)
      const [a, b] = curves(2); const r = TW.tween(a, b, o.copies, { match: o.match, refit: !!o.refit, tol: o.tol });
      out = doc; ids = [];
      r.curves.forEach((c, i) => { const x = D.add(out, 'curve', c, { name: (o.name || 'Tween') + ' ' + (i + 1) }); out = x.doc; ids.push(x.id); });
      report = { tween: { count: r.curves.length, match: r.match, reversed: r.reversed, deviation: r.deviation } }; break;
    }
    case 'curve.join': { const c = C.join(curves(2), o.tol); [out, ids[0]] = addNew(doc, 'curve', c, o.name); break; }
    case 'curve.split': { const [c] = curves(1); const [a, b] = C.split(c, at(c, o.at)); out = replaced(doc, o.curves[0], a); [out, ids[0]] = addNew(out, 'curve', b, o.name); break; }
    case 'surface.loft': {
      // MW.408: start / end = { kind, dir, surface (item id), edge, strength }; the panel's flat options (startKind …) mean the same
      const cond = (side) => {
        const x = o[side] || (o[side + 'Kind'] ? { kind: o[side + 'Kind'], dir: o[side + 'Dir'], strength: o[side + 'Strength'] } : null);
        if (!x || !x.kind || x.kind === 'free') return null;
        return { ...x, surface: x.surface ? geo(doc, x.surface, 'surface') : null };
      };
      const sa = cond('start'), sb = cond('end');
      const r = LE.loftEnds(curves(2), { degree: o.degree, start: sa, end: sb });
      [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report;
      for (const [side, name] of [['start', 'v0'], ['end', 'v1']]) {
        const x = cond(side), id = (o[side] || {}).surface;
        if (x && (x.kind === 'tangent' || x.kind === 'curvature') && id && r.report[side].kind !== 'free') out = D.link(out, ids[0], name, id, x.edge, x.kind === 'curvature' ? 'G2' : 'G1');
      }
      break;
    }
    case 'surface.ruled': { const [a, b] = curves(2); const r = K.ruled(a, b); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break; }
    case 'surface.extrude': { const [c] = curves(1); const r = K.extrude(c, o.dir); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break; }
    case 'surface.revolve': { const [c] = curves(1); const r = K.revolve(c, o.origin, o.axis, o.angle * Math.PI / 180); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break; }
    case 'surface.sweep1': { const [p, rail] = curves(2); const r = K.sweep1(p, rail, { tol: o.tol, frame: o.frame }); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break; }
    case 'surface.sweep2': { const [p, r1, r2] = curves(3); const r = K.sweep2(p, r1, r2, { tol: o.tol, keepHeight: o.keepHeight }); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break; }
    case 'surface.network': {
      const P = (o.profiles || []).map((c) => geo(doc, c, 'curve')), G = (o.guides || []).map((c) => geo(doc, c, 'curve'));
      const r = K.network(P, G, { tol: o.tol }); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break;
    }
    case 'surface.coons': {
      const [a, b, c, d] = curves(4); const r = K.coons(a, b, c, d); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report;
      const want = [0, 1, 2, 3].map((i) => (Array.isArray(o.continuity) ? o.continuity[i] : o['continuity' + (i + 1)]) || 'G0');
      if (want.some((w) => w !== 'G0')) { const m = patchMatch(doc, out, ids[0], want, o.neighbours); out = m.doc; report = { ...report, patch: m.edges }; }
      break;
    }
    case 'surface.match': {
      const r = M.matchSurface(geo(doc, o.surface, 'surface'), o.edge, geo(doc, o.target, 'surface'), o.targetEdge, { continuity: o.continuity });
      out = D.link(replaced(doc, o.surface, r.surface), o.surface, o.edge, o.target, o.targetEdge, o.continuity); report = r.report; break;
    }
    case 'surface.blend': {
      const r = M.blendSurface(geo(doc, o.a, 'surface'), o.edgeA, geo(doc, o.b, 'surface'), o.edgeB, { continuity: o.continuity, bulge: o.bulge });
      [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name);
      out = D.link(D.link(out, ids[0], 'u0', o.a, o.edgeA, o.continuity), ids[0], 'u1', o.b, o.edgeB, o.continuity); report = r.report; break;
    }
    case 'surface.offset': { const r = K.offset(geo(doc, o.surface, 'surface'), o.distance, { tol: o.tol }); [out, ids[0]] = addNew(doc, 'surface', r.surface, o.name); report = r.report; break; }
    case 'surface.extend': { const r = K.extend(geo(doc, o.surface, 'surface'), o.edge, o.length); out = replaced(doc, o.surface, r.surface); report = r.report; break; }
    case 'surface.rebuild': { const r = K.rebuild(geo(doc, o.surface, 'surface'), o.nu, o.nv, o.du, o.dv); out = replaced(doc, o.surface, r.surface); report = r.report; break; }
    case 'surface.insertKnot': { const s = geo(doc, o.surface, 'surface'); const [a, b] = o.dir === 'u' ? S.domainU(s) : S.domainV(s); out = replaced(doc, o.surface, S.insertKnot(s, o.dir, a + (b - a) * o.at, o.times)); break; }
    case 'surface.elevate': { out = replaced(doc, o.surface, S.elevate(geo(doc, o.surface, 'surface'), o.dir, o.by)); break; }
    case 'surface.trimCurve': case 'surface.trimRect': case 'surface.trimCircle': {
      const s = geo(doc, o.surface, 'surface'), it = D.item(doc, o.surface);
      const loop = id === 'surface.trimCurve' ? TR.curveLoop(s, geo(doc, o.curve, 'curve'), { tol: o.tol })
        : id === 'surface.trimRect' ? TR.rectLoop(s, o.u0, o.u1, o.v0, o.v1)
          : TR.circleLoop(s, o.u, o.v, o.r, 96);
      out = D.setTrim(doc, o.surface, TR.addLoop(s, it.trim || null, loop, { hole: !!o.hole }));
      report = { area: TR.area(s, D.item(out, o.surface).trim, { tol: 0.05 }) }; break;
    }
    case 'surface.planar': {
      const names = (o.curves || []).map((c) => c);
      const r = TR.planarFill(curves(1), { tol: o.tol, names });
      out = doc; ids = [];
      r.surfaces.forEach((f, i) => { const x = D.add(out, 'surface', f.surface, { name: (o.name || 'Flat surface') + (r.surfaces.length > 1 ? ' ' + (i + 1) : '') }); out = D.setTrim(x.doc, x.id, f.trim); ids.push(x.id); });
      report = { planar: { faces: r.surfaces.length, flatness: r.report.flatness, normal: r.report.plane.normal, areas: ids.map((id) => TR.area(D.item(out, id).surface, D.item(out, id).trim, { tol: 0.05 })) } }; break;
    }
    case 'surface.reverseNormal': {
      const s = geo(doc, o.surface, 'surface'), it = D.item(doc, o.surface), hit = B.solidOf(doc, o.surface);
      if (hit) fail('nurbs.err.reverse_solid', { id: o.surface, solid: hit.id });   // a face of a solid keeps pointing out of it
      const [ua, ub] = S.domainU(s), flip = ([u, v]) => [ua + ub - u, v];
      out = replaced(doc, o.surface, S.reverse(s, 'u'));
      if (it.trim) out = D.setTrim(out, o.surface, { outer: it.trim.outer ? it.trim.outer.map(flip) : null, holes: (it.trim.holes || []).map((h) => h.map(flip)) });
      report = { flipped: true };
      break;
    }
    case 'surface.isocurve': {
      const s = geo(doc, o.surface, 'surface'), it = D.item(doc, o.surface);
      if (!['u', 'v', 'both'].includes(o.dir)) fail('nurbs.err.iso_dir');
      if (!Number.isInteger(o.count) || o.count < 1 || o.count > 64) fail('nurbs.err.iso_count');
      if (o.count === 1 && !(typeof o.at === 'number' && o.at >= 0 && o.at <= 1)) fail('nurbs.err.iso_at');
      const shares = o.count === 1 ? [o.at]
        : Array.from({ length: o.count }, (_, i) => (o.ends ? i / (o.count - 1) : (i + 1) / (o.count + 1)));
      const along = o.dir === 'both' ? ['u', 'v'] : [o.dir];
      out = doc; ids = [];
      for (const d of along) {
        // a curve that runs along u has v fixed: isoCurve(s, 'v', t) (surface.js: isoCurve(s, 'u', t) is the curve at u = t, running in v)
        const [a, b] = d === 'u' ? S.domainV(s) : S.domainU(s);
        shares.forEach((sh, i) => {
          const t = sh >= 1 ? b : a + (b - a) * sh;
          const nm = (o.name || 'Isocurve ' + d) + (shares.length > 1 ? ' ' + (i + 1) : '');
          const x = D.add(out, 'curve', S.isoCurve(s, d === 'u' ? 'v' : 'u', t), { name: nm }); out = x.doc; ids.push(x.id);
        });
      }
      report = { isocurve: { count: ids.length, trimmed: !!it.trim } }; break;
    }
    case 'surface.unroll': case 'surface.wrapBack': {
      const s = geo(doc, o.surface, 'surface'), it = D.item(doc, o.surface);
      for (const k of ['spacing', 'maxStretch', 'tol']) if (k in o && !(typeof o[k] === 'number' && o[k] >= 0 && o[k] < 1e6)) fail('nurbs.err.unroll_option', { name: k });
      const bb = S.bbox(s), off = [bb.max[0] + 20 - 0, bb.min[1]];   // the flat piece lies beside the surface, on the z = 0 plane
      const opts = { tol: o.tol || 0.01, maxStretch: o.maxStretch, approx: !!o.approx };
      if (id === 'surface.wrapBack') {
        const flat = (o.curves || []).map((c) => C.transform(geo(doc, c, 'curve'), [1, 0, 0, -off[0], 0, 1, 0, -off[1], 0, 0, 1, 0, 0, 0, 0, 1]));
        if (!flat.length) fail('nurbs.err.need', { kind: 'curve', n: 1 });
        const r = UN.wrapBack(s, flat, opts);
        out = doc; ids = [];
        r.curves.forEach((w, i) => { const x = D.add(out, 'curve', w.curve, { name: (o.name || 'Wrapped curve') + (r.curves.length > 1 ? ' ' + (i + 1) : '') }); out = x.doc; ids.push(x.id); });
        report = { wrapBack: { count: ids.length, deviation: r.deviation, arcs: r.curves.map((w) => w.arc) } }; break;
      }
      const carried = (o.curves || []).map((c) => geo(doc, c, 'curve'));
      const r = UN.unroll(s, { ...opts, spacing: o.spacing, trim: it.trim || null, curves: carried });
      const at = (p) => [p[0] + off[0], p[1] + off[1], 0];
      out = doc; ids = [];
      const add = (curve, name) => { const x = D.add(out, 'curve', curve, { name }); out = x.doc; ids.push(x.id); };
      add(r.fit(r.edge.map(at), true), 'Unrolled outline');
      if (r.outline !== r.edge) add(r.fit(r.outline.map(at), true), 'Unrolled trimmed outline');
      r.holes.forEach((h, i) => add(r.fit(h.map(at), true), 'Unrolled hole ' + (i + 1)));
      r.rulings.forEach((l, i) => add(C.line(at(l[0]), at(l[1])), 'Fold line ' + (i + 1)));
      r.curves.forEach((c, i) => add(r.fit(c.points.map(at), false), 'Carried curve ' + (i + 1)));
      const geom = { outline: r.outline, edge: r.edge, holes: r.holes, rulings: r.rulings, curves: r.curves.map((c) => c.points) };
      report = { unroll: { areaSurface: r.areaSurface, areaFlat: r.areaFlat, stretch: r.stretch, width: r.width, height: r.height, seam: r.seam, approx: r.approx, dir: r.dir,
        folds: r.rulings.length, carried: r.curves.length, offSurface: Math.max(0, ...r.curves.map((c) => c.offSurface)), holes: r.holes.length, trimmed: !!it.trim, origin: off, unit: doc.unit || 'mm', geometry: geom } };
      break;
    }
    case 'surface.net': { const it = D.item(doc, o.surface); report = { net: { ...AN.controlNet(geo(doc, o.surface, 'surface')), trimmed: !!(it && it.trim) } }; break; }
    case 'surface.net_check': {
      if (!(o.tol > 0 && o.factor > 1 && o.minAngle >= 0)) fail('nurbs.err.net_option');
      report = { netCheck: AN.checkNet(geo(doc, o.surface, 'surface'), { tol: o.tol, factor: o.factor, minAngle: o.minAngle }) }; break;
    }
    case 'surface.remove_spare_knots': {
      if (!(o.tol > 0)) fail('nurbs.err.net_option');
      const r = AN.removeSpareKnots(geo(doc, o.surface, 'surface'), { tol: o.tol });
      if (r.removed.length) out = replaced(doc, o.surface, r.surface);
      report = { spareKnots: { removed: r.removed.length, list: r.removed, maxMovement: r.maxMovement, tol: o.tol } }; break;
    }
    case 'surface.untrim': { geo(doc, o.surface, 'surface'); out = D.setTrim(doc, o.surface, null); break; }
    case 'solid.box': { const r = B.box(doc, { corner: o.corner, size: o.size, name: o.name }); out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break; }
    case 'solid.cylinder': { const r = B.cylinder(doc, { base: o.base, axis: o.axis, radius: o.radius, height: o.height, name: o.name }); out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break; }
    case 'solid.sphere': { const r = B.sphere(doc, { center: o.center, radius: o.radius, name: o.name }); out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break; }
    case 'solid.make': {
      // none picked: every shown surface that is not in a solid yet
      const list = Array.isArray(o.surfaces) && o.surfaces.length ? o.surfaces : D.surfaces(doc).filter((i) => !i.hidden && !B.solidOf(doc, i.id)).map((i) => i.id);
      const r = B.addSolid(doc, list, { name: o.name, tol: o.tol }); out = r.doc; report = r.report; break;
    }
    case 'solid.union': case 'solid.subtract': case 'solid.intersect': {
      const r = B.boolean(env.manifold, doc, o.a, o.b, id.slice(6), { tol: o.tol, keep: !!o.keep, name: o.name });
      out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break;
    }
    case 'solid.fillet': {
      const sa = B.solidOf(doc, o.a), sb = B.solidOf(doc, o.b);
      if (!sa) fail('nurbs.err.fillet_face', { id: o.a, solid: '' });
      if (!sb || sb.id !== sa.id) fail('nurbs.err.fillet_face', { id: o.b, solid: sa.name || sa.id });
      const r = BL.fillet(env.manifold, doc, sa.id, o.a, o.b, { radius: o.radius, radius2: o.radius2 > 0 ? o.radius2 : null, section: o.section, rho: o.rho, distance2: o.distance2 > 0 ? o.distance2 : null, points: usePts(o) ? o.points : null, law: o.law, width: useWidth(o) ? o.width : null, tol: o.tol, name: o.name });
      out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break;
    }
    case 'solid.fillet_edges': {
      const f = Array.isArray(o.faces) ? o.faces : [];
      if (!f.length || f.length % 2) fail('nurbs.err.fillet_none');
      const sa = B.solidOf(doc, f[0]);
      if (!sa) fail('nurbs.err.fillet_face', { id: f[0], solid: '' });
      const edges = [];
      for (let i = 0; i < f.length; i += 2) {
        for (const x of [f[i], f[i + 1]]) { const sx = B.solidOf(doc, x); if (!sx || sx.id !== sa.id) fail('nurbs.err.fillet_face', { id: x, solid: sa.name || sa.id }); }
        const pe = Array.isArray(o.perEdge) && o.perEdge[i / 2] ? o.perEdge[i / 2] : null;   // MW.413: radius points / width for this edge only
        edges.push(pe ? { a: f[i], b: f[i + 1], points: pe.points || null, law: pe.law, width: pe.width > 0 ? pe.width : null } : { a: f[i], b: f[i + 1] });
      }
      const r = BL.filletEdges(env.manifold, doc, sa.id, edges, { radius: o.radius, radius2: o.radius2 > 0 ? o.radius2 : null, section: o.section, rho: o.rho, distance2: o.distance2 > 0 ? o.distance2 : null, points: usePts(o) ? o.points : null, law: o.law, width: useWidth(o) ? o.width : null, tol: o.tol, name: o.name, corners: o.corners !== false });
      out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break;
    }
    case 'solid.thicken': {
      const r = BL.thicken(doc, o.surface, { thickness: o.thickness, side: o.flip ? -1 : 1, tol: o.tol, name: o.name });
      out = r.doc; report = r.report; ids = B.solid(out, r.id).faces; break;
    }
    case 'scan.fit': {
      if (!env.scan) fail('nurbs.err.scan_none');
      const res = RV.fit(env.scan, { tol: o.tol, minShare: o.minShare, maxPatches: o.maxPatches });
      const r = RV.intoDoc(D, doc, res); out = r.doc; ids = r.ids;
      report = { scan: { ...res.report, list: res.patches.map((p, i) => ({ id: r.ids[i], name: p.name, kind: p.kind, tris: p.tris, trimmed: !!p.trim, note: p.note || null, radius: p.model && p.model.r !== undefined ? p.model.r : null, halfAngle: p.model && p.model.halfAngle !== undefined ? p.model.halfAngle : null, blend: p.blend || null, ...p.stats })), pieces: res.unfitted } };
      break;
    }
    case 'scan.solid': {
      const list = D.surfaces(doc).filter((i) => !i.hidden && !B.solidOf(doc, i.id)).map((i) => i.id);
      // scan faces meet only to within the scan's own error: try the smallest weld distance that closes (a larger one can fold a small
      // part flat), never more than the stitch distance asked for; the one used is in the report
      let r = null, err = null;
      for (const weld of [null, ...Array.from({ length: 20 }, (_, i) => Math.round((i + 1) * 2) / 100)])  {   // 0.02 mm steps up to 0.4: whether a join closes is not monotone in the distance
        if (weld !== null && weld > o.gap) break;
        try { const x = B.addSolid(doc, list, { name: o.name || 'Scan solid', tol: B.TOL, weld, gap: o.gap }); if (x.report.volume > 0) { r = x; r.report = { ...x.report, weld: weld ?? B.TOL * 0.25 }; break; } } catch (e) { err = e; if (!e || e.code !== 'nurbs.err.solid_open') throw e; }
      }
      if (!r) throw err || C.fail('nurbs.err.solid_open', { name: '', edges: 0, gap: o.gap, tol: B.TOL });
      out = r.doc; report = r.report; break;
    }
    case 'cage.surfaces': {
      if (!env.cage) fail('nurbs.err.cage_none');
      const res = CG.quadMeshToSurfaces(env.cage);
      if (!res.patches.length) fail('nurbs.err.cage_nopatch', { n: res.pending.length });
      out = doc; ids = [];
      for (const p of res.patches) { const r = D.add(out, 'surface', p.surface, { name: 'SubD ' + (p.quad + 1) }); out = r.doc; ids.push(r.id); }
      const why = (k) => res.pending.filter((x) => x.why === k).length;
      report = { cage: { patches: res.patches.length, quads: env.cage.quads.length, boundary: why('boundary'), valence: why('valence'), open: why('open') } };
      break;
    }
    case 'solid.ungroup': { out = B.removeSolid(doc, o.solid); break; }
    default: fail('nurbs.err.no_command', { id });
  }
  const cont = D.continuity(out);
  return { doc: out, ids, report, problems: cont.problems };
}

// ------------------------------------------------------------------------------------------------ MW.259: curves from edges and borders

const round = (v) => Math.round(v * 1e4) / 1e4;

/** One edge a host handed over → { curve, kind, radius, deviation }. */
function edgeCurveOf(e, tol) {
  if (e.type === 'line') return { curve: C.line(e.a, e.b), kind: 'line' };
  if (e.type === 'circle' && e.circ) return { curve: C.arcOnCircle(e.circ, e.a, e.at, e.b, !!e.closed), kind: e.closed ? 'circle' : 'arc', radius: e.circ.r };
  const f = F.curveFromPolyline(e.points, tol);
  return { curve: f.curve, kind: 'fit', deviation: f.maxDeviation };
}

/** The area a closed run of points goes round (Newell: the size of its area vector). */
function loopArea(c) {
  const P = C.tessellate(c, { tol: 0.05 }).points;
  let n = [0, 0, 0];
  for (let i = 0; i < P.length; i++) n = V.add(n, V.cross(P[i], P[(i + 1) % P.length]));
  return V.len(n) / 2;
}

/** A surface's border: its trim loop fitted, else its four edges (a zero-length one and the two sides of a seam are no border). */
function surfaceBorder(s, trim, { tol, holes }) {
  const out = [];
  const loop = (L) => { const P = TR.onSurface(s, L, { tol: tol / 4 }).map((x) => x.p); const f = F.curveFromPolyline([...P, P[0]], tol); return { curve: f.curve, kind: 'fit', deviation: f.maxDeviation }; };
  if (trim && trim.outer && !TR.wholePatch(s, trim.outer)) out.push(loop(trim.outer));
  else {
    const E = S.EDGES.map((e) => S.edgeCurve(s, e));   // u0, u1, v0, v1
    const flat = E.map((c) => C.arcLength(c) <= tol);
    const seam = (i, j) => !flat[i] && !flat[j] && [0, 0.25, 0.5, 0.75, 1].every((t) => { const [a, b] = C.domain(E[i]); return C.closestParam(E[j], C.point(E[i], a + (b - a) * t)).d <= tol; });
    const drop = [seam(0, 1), seam(0, 1), seam(2, 3), seam(2, 3)];
    E.forEach((c, i) => { if (!flat[i] && !drop[i]) out.push({ curve: c, kind: 'side' }); });
  }
  if (holes && trim) for (const h of trim.holes || []) out.push(loop(h));
  return out;
}

/**
 * The curves of 'curve.edges'. Picked surfaces (o.surfaces) give their borders. env.edges, from a host with bodies:
 * { edges: [edge], faces: [{ flat, edges: [edge] }], names }, edge = { type: 'line', a, b } | { type: 'circle', circ: { c, n, r }, a, at, b,
 * closed } | { type: 'curve', points }. Edges picked one by one that meet end to end become one curve; a face gives each of its borders
 * as one curve (a flat face: only the outer one unless `holes`).
 */
function edgeCurves(doc, o, host) {
  const names = { line: 'Line', arc: 'Arc', circle: 'Circle', fit: 'Edge curve', side: 'Border', joined: 'Joined edges', border: 'Border', ...((host && host.names) || {}) };
  const tol = o.tol, joinTol = Math.max(tol, 1e-3);
  const made = [], radii = [], fitted = [];
  let edges = 0, left = 0;
  const note = (pieces) => { for (const p of pieces) { edges++; if (p.radius) radii.push(round(p.radius)); if (p.kind === 'fit') fitted.push(p.deviation); } };
  const named = (piece) => (piece.radius ? names[piece.kind] + ' R' + round(piece.radius) : names[piece.kind]);

  const loose = ((host && host.edges) || []).map((e) => edgeCurveOf(e, tol));
  note(loose);
  for (const run of C.chain(loose.map((p) => p.curve), joinTol)) made.push({ curve: run.curve, name: run.members.length > 1 ? names.joined : named(loose[run.members[0]]) });
  for (const face of (host && host.faces) || []) {
    const pieces = face.edges.map((e) => edgeCurveOf(e, tol));
    let runs = C.chain(pieces.map((p) => p.curve), joinTol);
    if (face.flat && !o.holes && runs.length > 1) {
      const area = runs.map((r) => loopArea(r.curve)), big = area.indexOf(Math.max(...area));
      left += runs.length - 1; runs = [runs[big]];
    }
    for (const run of runs) { note(run.members.map((i) => pieces[i])); made.push({ curve: run.curve, name: run.members.length > 1 ? names.border : named(pieces[run.members[0]]) }); }
  }
  for (const id of o.surfaces || []) {
    const it = D.item(doc, id);
    if (!it || it.kind !== 'surface') fail('nurbs.err.no_item', { id });
    const pieces = surfaceBorder(it.surface, it.trim || null, { tol, holes: !!o.holes });
    note(pieces);
    pieces.forEach((p, i) => made.push({ curve: p.curve, name: names.border + ' ' + (it.name || it.id) + (pieces.length > 1 ? ' ' + (i + 1) : '') }));
  }
  if (!made.length) fail('nurbs.err.edges_none');
  let out = doc;
  const ids = made.map((m) => { const x = D.add(out, 'curve', m.curve, { name: m.name }); out = x.doc; return x.id; });
  const closed = made.filter((m) => { const e = C.endsOf(m.curve); return V.dist(e.start, e.end) <= joinTol; }).length;
  return { doc: out, ids, report: { count: ids.length, closed, edges, radii: [...new Set(radii)], fitted: fitted.length, maxDeviation: fitted.length ? Math.max(...fitted) : 0, holesLeft: left } };
}

function clamped(n, p) { const U = new Array(p + 1).fill(0); for (let i = 1; i < n - p; i++) U.push(i / (n - p)); for (let i = 0; i <= p; i++) U.push(1); return U; }
const at = (c, f) => { const [a, b] = C.domain(c); return a + (b - a) * f; };

export function panel(doc, { tol } = {}) {
  const items = doc.items.map((it) => (it.kind === 'curve'
    ? { id: it.id, name: it.name, kind: 'curve', degree: it.curve.deg, cvs: it.curve.cvs.length, knots: it.curve.knots.length, rational: !!it.curve.w }
    : { id: it.id, name: it.name, kind: 'surface', degree: [it.surface.degU, it.surface.degV], cvs: [it.surface.cvs.length, it.surface.cvs[0].length], rational: !!it.surface.w }));
  const ids = D.surfaces(doc).map((it) => it.id);
  const { report, problems } = D.continuity(doc, tol ? { tol } : {});
  const edges = report.edges.map((e) => ({ a: ids[e.a], edgeA: e.edgeA, b: ids[e.b], edgeB: e.edgeB, want: e.want, got: e.cls, gap: e.gap, angle: e.angle, dk: e.dk.max, flipped: e.flipped }));
  const sols = B.solids(doc).map((b) => ({ id: b.id, name: b.name, faces: b.faces.length }));
  return { items, edges, problems, tol: report.tol, solids: sols };
}
