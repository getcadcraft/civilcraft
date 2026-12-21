/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel-smlib is a library; its errors are codes (krn.err.*), the host words them. */
/**
 * index.js — cc-kernel-smlib (0.12 KRN.1 phase 4, session `krn-phase4-smlib`): the `smlib` engine of the kernel contract
 * (docs/apps/kernel.md, CONTRACT 1). It wraps NVIDIA SMLib (Apache-2.0) built to WebAssembly by tools/kernel-smlib/build.sh
 * (public_html/assets/vendor/smlib/current/) for what our own JS engine does not do exactly: fillets with corner blends, chamfers,
 * shells, sweeps, lofts. DOM-free. It imports nothing by path from outside this folder and never loads the WebAssembly by itself:
 * the host hands it a loader, and nothing is fetched before `ready()` is called (an add-on brings this engine; no app imports it
 * by default).
 *
 *   createSmlibEngine({ load, nurbs?, id? }) → engine
 *     load:  () => Promise<module>   the set-up module, e.g. () => import(url).then((m) => m.default())
 *     nurbs: the host's cc-nurbs namespace (optional): with it a solid crosses to and from the `nurbs` engine as 'krn.nurbs'
 *
 * The engine (the contract's interface): id 'smlib', contract 1, loaded, ready(), caps, primitive, boolean, tessellate, measure,
 * faces, edges, toStep, fromStep (both refuse: krn.err.unsupported), exportSolid, importSolid, feature, dispose.
 *
 *   feature(name, solid, args, opts):
 *     'fillet'  { edges: [edge selector], radius, chain? }     round edges; edges that meet get a corner blend from the kernel
 *     'chamfer' { edges: [edge selector], distance, chain? }   the flat between the two contact lines of a ball of that radius
 *                                                              (on a 90° edge: `distance` back on each face)
 *     'shell'   { open: [face selector], thickness }           thickness > 0 inward, < 0 outward
 *     'offset'  { distance }  the whole solid grown (distance > 0) or shrunk (< 0) by distance, corners kept SHARP (the kernel's
 *                             shell with no opened face, then its offset faces alone built as a solid). Every face keeps its
 *                             name. Refused (causes offset_kernel, offset_faces, offset_cuts, offset_empty) when the kernel
 *                             cannot, a face would be lost or turned over, or the result comes nearer the source than distance.
 *     'extrude' { profile: [curve], direction, distance }      solid = null for the four that make a new solid
 *     'revolve' { profile: [curve], base, axis, angle }        angle in radians, 2π = a full turn
 *     'sweep'   { profile: [curve], path: [curve] }            path: lines and arcs head to tail in one plane (a corner is
 *                                                              mitred), starting at the centre of the profile's bounding box and
 *                                                              square to the profile there (the kernel carries the profile by
 *                                                              that centre; a result whose start is not the profile as given is
 *                                                              refused: cause sweep_anchor) — or ONE free curve (`nurbs`), of
 *                                                              which only the shape is used: the profile stays where it is
 *     'loft'    { sections: [[curve]], degree? }               degree across the sections: 1 (default), 2 or 3
 *     args.name names the feature: its faces are `<name>.…` (see "Face names").
 *   edge selector: an edge row's `index` · an edge row's `key` ('A|B' or 'A|B#1') · { faces: [nameA, nameB] } (every edge between
 *     them) · { at: [x, y, z] } (the nearest edge; refused when further than 1e-6 of the solid's size)
 *   face selector: a face row's `name` · its `index` · { at: [x, y, z] }
 *   curve: { kind: 'line', a, b } · { kind: 'arc', c, x, y, r, t0, t1 } (from angle t0 to t1 > t0, counter-clockwise about x × y)
 *     · { kind: 'circle', c, x, y, r } · { kind: 'ellipse', c, x, y, a, b, t0?, t1? } · { kind: 'nurbs', degree, knots, cps, w? }
 *     (see curves.js for helpers that write them)
 *
 * Face names (measured: docs/0.12-sessions/krn-phase4-smlib.md). A face keeps its name through every operation here; a face that
 * is split gives each piece the same name (rows then read `name`, `name#1`, …, ordered by position); merged faces keep one name.
 *   primitives: `<name>.xmin|xmax|ymin|ymax|zmin|zmax` (box), `.side`, `.start`, `.end` (cylinder, cone), `.surface` (sphere, torus)
 *   fillet / chamfer: `<name>.fillet:<A>|<B>` / `.chamfer:<A>|<B>` (A, B the two faces of the edge), `.corner:<A>|<B>|<C>`
 *   shell: the offset copy of face A is `<name>.inner:<A>` (`.outer:` when outward), the rim `<name>.rim:<A>` or `.rim#<k>`
 *   extrude / revolve: `.start`, `.end`, `.side:<i>` (curve i of the profile); sweep: `.start`, `.end`, `.side#<k>`;
 *   loft: `.start`, `.end`, `.side:<k>`
 *
 * `method` of a solid's Result says what the solid is MADE OF: 'exact' when every face is a plane, cylinder, cone, sphere or torus
 * and every edge between two faces a line, circle or ellipse; otherwise 'approximate' with `why: 'spline_geometry'`, `tol` = the
 * kernel's own tolerance and the counts `splineFaces`, `splineEdges`: SMLib then holds some face or edge as a spline it fitted,
 * which this engine cannot certify to 1e-9 (opts.require: 'exact' refuses such a result). The `volume`, `area` and `centroid`
 * beside it say how they were measured in `measured: { by: 'nurbs' | 'kernel', method, accuracy? }` (see caps.measure).
 *
 * 0.12 KRN.1 phase 3 (the hand-over gaps; convert.js says how). `exportSolid` writes 'krn.nurbs' also for a solid with spline
 * edges or free-form faces: the edges as cc-nurbs's FITTED curves, and beside `doc` what was measured — `fitted: { edges, dev, gap }`,
 * `freeFaces`, `measured` (cc-nurbs's own measure of what it was handed: 'exact' | 'surface' | 'approximate'). What cannot be
 * written is left out with `notes['krn.nurbs']` = a code: `edge_other`, `surface_other`, `seam`, `face_shape`, `pole`, `arc`,
 * `display_open`, `measure`, `edge_off_vertex` … `importSolid` of 'krn.nurbs' takes formula (ssi) edges, B-spline edges and
 * free-form faces; its Result then also says `fittedOnImport` (formula edges fitted on the way, with `fitDev`, mm: the solid is
 * 'approximate' here), `splineEdgesIn`, `freeFacesIn`, `seamCuts` (spline edges cut where they cross a seam) and `reframed`
 * (sphere faces offered on another frame of the same sphere after the kernel's trimming refused the first).
 *
 * 0.12 KRN.1 phase 3c:
 *   transform(solid, matrix, { suffix })   a rigid motion (the kernel's own transform) or a reflection (the solid's exact topology
 *       mirrored record by record and built again: analytic solids only); matrix = 16 numbers row by row; suffix is added to every
 *       face name. caps.transform 'exact'.
 *   feature('fillet', …, { radius, radius2 })   radius2: a round whose radius runs linearly from radius to radius2 along each edge
 *       (the kernel's variable-radius fillet; which end is the start is the kernel's own edge direction). The result holds spline
 *       faces: 'approximate'.
 *   feature('shell'): when the kernel refuses, the solid is built again with clear seams and shelled (Result `reseamed`; see there).
 *   Names of merged faces: the kernel keeps ONE name for faces that merge in a Boolean. This engine keeps the others beside it:
 *       a face row's `aka` lists every name the face absorbed (worked out after each Boolean from the names that went missing: a
 *       missing face whose own point now lies on a face of the same surface and facing answers to that face). `aka` crosses to and
 *       from the `nurbs` engine in 'krn.nurbs' and comes in with 'krn.smlib' / 'krn.topo' (faces[i].aka).
 *   importSolid also takes 'krn.topo' (lib/kernel shapes.js: the same shape as 'krn.smlib'); opts.seams: 'clear' (see feature 'shell').
 */
import { toRows, uniqueFaceNames } from './rows.js';
import { fromCcNurbs, toCcNurbs, exactMeasure, sphereFrames, sameSurface, movedTopology, Refused } from './convert.js';
import { nativeCurve } from './curves.js';

export const CONTRACT = 1;
export const VERSION = '0.12.0';
/** Relative accuracy asked of the kernel's integrals (volume, area, centroid). SMLib advises against asking below 1e-8; the K.1
 *  parts measured 1e-9 … 1e-16 at this setting (the gate table). Where its integration does not converge at the setting asked (a
 *  whole sphere: measured), the module loosens it ten-fold at a time down to 1e-6 and every measure says the accuracy it was
 *  computed at (`accuracy`). */
export const MEASURE_ACCURACY = 1e-9;
/** Default angle a curve or surface may turn within one tessellation step (radians): 15°, the setting SMLib's own KNOWN_ISSUES
 *  gives as the workaround for triangles wound inside out beside fillets. */
export const TESS_ANGLE = Math.PI / 12;

export class KernelError extends Error {
  constructor(code, vars = {}) { super(code); this.name = 'KernelError'; this.code = code; this.vars = vars; }
}
const bad = (arg) => new KernelError('krn.err.args', { arg });
const unsupported = (cap) => new KernelError('krn.err.unsupported', { cap });
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isVec = (p) => Array.isArray(p) && p.length === 3 && p.every(isNum);
const OPS = { union: 0, subtract: 1, intersect: 2 };
const FEATURES = ['fillet', 'chamfer', 'shell', 'offset', 'extrude', 'revolve', 'sweep', 'loft'];
const PRIMS = ['box', 'cylinder', 'cone', 'sphere', 'torus'];

function capsOf(loaded, hasNurbs, hasHeal = false) {
  const exact = Object.fromEntries(PRIMS.map((k) => [k, 'exact']));
  return {
    loaded, async: false,
    primitives: exact,
    // a Boolean of analytic faces whose intersection is a line, circle or ellipse stays analytic; SMLib fits a spline to any other
    // intersection curve (crossing cylinders), and each Result says which it was
    surfaces: { plane: 'exact', cylinder: 'exact', cone: 'exact', sphere: 'exact', torus: 'exact', nurbs: 'approximate' },
    // measure. SMLib's own integral runs over its trimmed parametrisation: where an edge is not an iso-line of its face (an
    // ellipse on a cylinder) the 2-D trim curve is a spline fitted within the body's tolerance (1e-5 mm by default). Measured
    // against closed forms: 1e-16 … 1e-12 on planes and square-cut cylinders, 3e-8 on crossing cylinders, 2e-8 on a whole sphere:
    // 'approximate'. With cc-nurbs handed in, a solid of planes, cylinders, cones and spheres (and tori, once cc-nurbs has them)
    // with line, circle and ellipse edges is measured by cc-nurbs's exact line integrals over this engine's topology instead
    // (1e-16 on the same parts): 'exact' is then the best a measure can be here, and each call says which it was (`by`).
    boolean: 'exact', measure: hasNurbs ? 'exact' : 'approximate', tessellate: 'approximate', faces: 'exact', edges: 'exact',
    stepWrite: 'none', stepRead: 'none', transform: 'exact',
    // MW.1192: the kernel's own repair call, when the loaded build carries it ('none' otherwise: heal() then says krn.err.no_heal)
    heal: hasHeal ? 'exact' : 'none',
    features: FEATURES.slice(),
    exports: hasNurbs ? ['krn.smlib', 'krn.nurbs', 'mesh'] : ['krn.smlib', 'mesh'],
    imports: hasNurbs ? ['krn.smlib', 'krn.nurbs', 'krn.topo'] : ['krn.smlib', 'krn.topo'],
  };
}

export function createSmlibEngine({ load, nurbs = null, id = 'smlib' } = {}) {
  if (typeof load !== 'function') throw bad('load');
  let M = null, loading = null, nextN = 1;
  const solids = new Map();   // n → { h (the module's handle), name, topo, rows }

  const engine = {
    id, kernel: 'exact', contract: CONTRACT, loaded: false, caps: capsOf(false, !!nurbs),
    ready, primitive, boolean, tessellate, measure, faces, edges, toStep, fromStep, exportSolid, importSolid, feature, transform, heal, dispose,
    /** Not in the contract: how many solids the module holds (the leak check of the gate). */
    live: () => ({ handles: solids.size, native: M ? M.liveCount() : 0 }),
    /** Not in the contract: the exact topology of a solid as plain data (bind_topo.cpp's shape; what exportSolid writes). */
    topology: (solid) => topoOf(entry(solid)),
  };

  function ready() {
    if (M) return Promise.resolve(engine);
    if (!loading) {
      loading = Promise.resolve().then(load).then((mod) => {
        if (!mod || typeof mod.box !== 'function' || typeof mod.liveCount !== 'function') throw new KernelError('krn.err.failed', { cause: 'module_shape', vars: {} });
        M = mod; engine.loaded = true; engine.caps = capsOf(true, !!nurbs, typeof mod.heal === 'function'); loading = null;
        return engine;
      }, (e) => { loading = null; throw e instanceof KernelError ? e : new KernelError('krn.err.failed', { cause: 'load', vars: { message: String((e && e.message) || e) } }); });
    }
    return loading;
  }

  // ---------------------------------------------------------------------------------------------- the module boundary

  /** A WebAssembly trap leaves the instance in an unknown state: everything it held is gone and the engine is not loaded any more
   *  (ready() loads a fresh one). */
  function crashed(e) {
    M = null; solids.clear(); engine.loaded = false; engine.caps = capsOf(false, !!nurbs);
    return new KernelError('krn.err.failed', { cause: 'engine_crash', vars: { message: String((e && e.message) || e) } });
  }
  function refusal(r) {
    const cause = String(r.code || 'krn.err.kernel').replace(/^krn\.err\./, '');
    if (cause === 'handle') return new KernelError('krn.err.handle', {});
    if (/^(bad_|zero_vector|frame|no_curves|no_edges|loft_sections|bool_same|bool_op)/.test(cause)) return new KernelError('krn.err.args', { arg: r.where || cause, cause });
    return new KernelError('krn.err.failed', { cause, vars: { status: r.status || 0, where: r.where || '', trace: r.trace || [] } });
  }
  function call(fn, ...args) {
    if (!M) throw new KernelError('krn.err.not_ready', {});
    let text;
    try { text = M[fn](...args); } catch (e) { throw crashed(e); }
    const r = JSON.parse(text);
    if (!r.ok) throw refusal(r);
    return r;
  }
  function entry(solid) {
    if (!M) throw new KernelError('krn.err.not_ready', {});
    const s = solid && solid.engine === id && Number.isInteger(solid.n) ? solids.get(solid.n) : null;
    if (!s || s.handle !== solid) throw new KernelError('krn.err.handle', {});
    return s;
  }
  function adopt(h, name, aka = null) {
    const n = nextN++, handle = Object.freeze({ engine: id, n });
    // aka: Map(a face's kernel name → [the other names it answers to]); only names the solid still has are kept (rowsOf)
    const s = { h, n, handle, name: name || '', topo: null, lite: null, rows: null, aka: aka && aka.size ? aka : null };
    solids.set(n, s);
    return s;
  }
  function drop(s) { solids.delete(s.n); if (M) call('dispose', s.h); }

  /** Volume, area and centroid of a solid, the best way there is: cc-nurbs's exact measure over the topology when the host handed
   *  cc-nurbs in and the solid can be written as its topology (by: 'nurbs', method 'exact'); else SMLib's own integral
   *  (by: 'kernel', method 'approximate', `accuracy` = the integration setting that converged). by = 'kernel' asks for the latter. */
  function measureBest(s, acc, by) {
    // a handle's solid never changes, so each way of measuring it is done once (SMLib's own integral of a free-form solid takes
    // seconds: an export after the solid was made must not pay for it again)
    const memo = s.measures || (s.measures = new Map());
    if (by !== 'kernel' && nurbs) {
      if (!memo.has('nurbs')) memo.set('nurbs', exactMeasure(nurbs, topoLite(s)));
      const m = memo.get('nurbs');
      if (m) return { ...m, centroid: m.centroid.slice(), by: 'nurbs', method: 'exact' };
    }
    const key = 'kernel:' + acc;
    if (!memo.has(key)) {
      const k = call('measure', s.h, acc);
      if (!k.solid) throw new KernelError('krn.err.failed', { cause: 'not_solid', vars: {} });
      memo.set(key, { volume: k.volume, area: k.area, centroid: k.centroid, accuracy: k.accuracy });
    }
    const k = memo.get(key);
    return { volume: k.volume, area: k.area, centroid: k.centroid.slice(), by: 'kernel', method: 'approximate', accuracy: k.accuracy };
  }

  /** The Result of an operation that made the module's solid `h`: counts, method and (unless opts.measure === false) measures. */
  function finish(t0, h, name, opts = {}, extra = {}, aka = null) {
    let st;
    try { st = call('stats', h); } catch (e) { if (M) { try { M.dispose(h); } catch (_) { /* gone with the instance */ } } throw e; }
    const method = st.analytic ? 'exact' : 'approximate';
    if (method !== 'exact' && opts.require === 'exact') { call('dispose', h); throw new KernelError('krn.err.not_exact', { why: 'spline_geometry' }); }
    if (!st.solid) { call('dispose', h); throw new KernelError('krn.err.failed', { cause: 'not_solid', vars: {} }); }
    const out = { ok: true, engine: id, method, ms: 0, ...extra };
    if (method !== 'exact') { out.why = 'spline_geometry'; out.tol = st.tol; out.splineFaces = st.splineFaces; out.splineEdges = st.splineEdges; }
    const s = adopt(h, name, aka);
    if (opts.measure !== false) {
      let m; try { m = measureBest(s, MEASURE_ACCURACY, opts.measureBy); } catch (e) { if (M) drop(s); throw e; }
      out.volume = m.volume; out.area = m.area; out.centroid = m.centroid; out.measured = { by: m.by, method: m.method }; if (m.accuracy) out.measured.accuracy = m.accuracy;
    }
    out.faces = st.faces; out.edges = st.edges; out.vertices = st.vertices; out.shells = st.shells; out.genus = st.shells - st.euler / 2;
    out.solid = s.handle;
    out.ms = now() - t0;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- the contract

  function primitive(kind, args = {}, opts = {}) {
    if (!M) throw new KernelError('krn.err.not_ready', {});
    if (!PRIMS.includes(kind)) throw unsupported('primitives.' + kind);
    const t0 = now(), name = typeof args.name === 'string' && args.name ? args.name : kind;
    const need = (k, ok) => { if (!ok(args[k])) throw bad(k); return args[k]; };
    const pos = (x) => isNum(x) && x > 0;
    let r;
    if (kind === 'box') { const size = need('size', (s) => isVec(s) && s.every(pos)); r = call('box', need('corner', isVec), size[0], size[1], size[2], name); }
    else if (kind === 'cylinder') r = call('cylinder', need('base', isVec), need('axis', isVec), need('radius', pos), need('height', pos), name);
    else if (kind === 'cone') {
      const r2 = args.radius2 === undefined ? 0 : args.radius2;
      if (!(isNum(r2) && r2 >= 0)) throw bad('radius2');
      r = call('cone', need('base', isVec), need('axis', isVec), need('radius', (x) => isNum(x) && x >= 0 && x + r2 > 0), r2, need('height', pos), name);
    } else if (kind === 'sphere') r = call('sphere', need('center', isVec), need('radius', pos), name);
    else { const minor = need('minor', pos); r = call('torus', need('center', isVec), need('axis', isVec), need('major', (x) => pos(x) && x > minor), minor, name); }
    return finish(t0, r.solid, name, opts);
  }

  /** a and b stay valid. Not in the contract: opts.consume = true disposes both as part of the call (no copies are made: a long
   *  chain of Booleans runs faster); opts.measure = false leaves volume, area and centroid out of the Result. */
  function boolean(a, b, op, opts = {}) {
    const t0 = now(), sa = entry(a), sb = entry(b);
    if (!(op in OPS)) throw bad('op');
    if (sa === sb) throw bad('b');
    // what the operands' faces are called, before the kernel merges any (see absorbed). With opts.consume the operands are gone
    // after the call and nothing could be asked of them, so names that merge away there are not kept unless opts.aka === true
    // (then their faces are read first: slower); opts.aka === false skips it everywhere. Neither option is in the contract.
    const track = opts.aka === true || (opts.aka !== false && !opts.consume);
    const before = !track ? null : opts.consume ? [facesBefore(sa), facesBefore(sb)] : [{ s: sa, names: namesOf(sa.h) }, { s: sb, names: namesOf(sb.h) }];
    let h;
    if (opts.consume) {
      let r;
      try { r = call('boolean', sa.h, sb.h, OPS[op], true); }
      catch (e) { if (e.vars && e.vars.cause === 'bool_failed_consumed') { solids.delete(sa.n); solids.delete(sb.n); } throw e; }
      solids.delete(sa.n); solids.delete(sb.n);
      h = r.solid;
    } else h = call('boolean', sa.h, sb.h, OPS[op], false).solid;
    const aka = new Map();
    for (const m of [sa.aka, sb.aka]) if (m) for (const [k, v] of m) aka.set(k, [...(aka.get(k) || []), ...v.filter((x) => !(aka.get(k) || []).includes(x))]);
    if (before) { try { absorbed(h, before, op, aka); } catch (e) { if (M) { try { M.dispose(h); } catch (_) { /* gone */ } } throw e; } }
    return finish(t0, h, sa.name, opts, {}, aka);
  }

  /** A solid's faces as a Boolean meets them: [{ name, s, out, at }] (the kernel's names; `at` a point inside the face). */
  function facesBefore(s) { return topoLite(s).faces.map((f) => ({ name: f.name, s: f.s, out: f.out, at: f.at, aka: (s.aka && s.aka.get(f.name)) || null })); }
  /** The names of a solid's faces (the module's own short call; an older module: from the topology). */
  const namesOf = (h) => (typeof M.faceNames === 'function' ? call('faceNames', h).names : call('topology', h, false).faces.map((f) => f.name));
  /**
   * Names that merged away in a Boolean (0.12 phase 3c). The kernel gives faces that become one face ONE name. For every name of
   * an operand that the result no longer has: when that face's own inside point now lies ON a result face of the same surface
   * that faces the same way (a subtracted solid's faces face the other way in the result), that result face has absorbed it and
   * answers to its name too (`aka`, with whatever the absorbed face itself answered to). A face that is simply gone (inside the
   * other solid, cut away) lies on no such face and is forgotten.
   */
  function absorbed(h, before, op, aka) {
    const have = new Set(namesOf(h));
    // nothing went missing (the usual case): nothing to work out, and no topology is read
    before = before.map((b) => (Array.isArray(b) ? b : b.names.every((n) => have.has(n)) ? [] : facesBefore(b.s)));
    if (!before.some((list) => list.some((f) => f.name && !have.has(f.name)))) { for (const k of [...aka.keys()]) if (!have.has(k)) aka.delete(k); return; }
    let topo = null;
    const lite = () => topo || (topo = call('topology', h, false));
    const size = Math.hypot(...[0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (const p of lite().vertices) { if (p[k] < lo) lo = p[k]; if (p[k] > hi) hi = p[k]; } return hi > lo ? hi - lo : 0; })) || 1;
    before.forEach((list, k) => {
      const flip = k === 1 && op === 'subtract' ? -1 : 1, lost = new Map();
      for (const f of list) if (!have.has(f.name) && f.name && Array.isArray(f.at)) { if (!lost.has(f.name)) lost.set(f.name, f); }
      for (const [name, f] of lost) {
        const r = call('faceAt', h, f.at);
        if (!(r.distance <= 1e-9 * size)) continue;
        const g = lite().faces[r.face];
        if (!g || !g.name || g.name === name || !sameSurface(g.s, f.s) || !sameFacing(g, f, flip)) continue;
        const list2 = aka.get(g.name) || [];
        for (const n of [name, ...(f.aka || [])]) if (n !== g.name && !list2.includes(n)) list2.push(n);
        aka.set(g.name, list2);
      }
    });
    // names the result does not have cannot be answered to by a face of theirs
    for (const k of [...aka.keys()]) if (!have.has(k)) aka.delete(k);
  }
  /** Do two faces of one surface face the same way? (`out` is against each record's own natural normal: a plane's two records may
   *  be written with opposite normals; the other classes' natural normals are their own geometry.) */
  function sameFacing(g, f, flip) {
    if (g.s.kind === 'plane') { const d = g.s.n[0] * f.s.n[0] + g.s.n[1] * f.s.n[1] + g.s.n[2] * f.s.n[2]; return (d > 0 ? 1 : -1) * g.out * f.out * flip > 0; }
    return g.out * f.out * flip > 0;
  }

  function tessellate(solid, opts = {}) {
    const t0 = now(), s = entry(solid);
    const tol = opts.tol === undefined ? 0.05 : opts.tol, angle = opts.angle === undefined ? TESS_ANGLE : opts.angle;
    if (!(isNum(tol) && tol >= 0)) throw bad('tol');
    if (!(isNum(angle) && angle >= 0)) throw bad('angle');
    let o;
    try { o = M.tessellate(s.h, tol, angle * 180 / Math.PI, isNum(opts.maxEdge) ? opts.maxEdge : 0); } catch (e) { throw crashed(e); }
    const r = JSON.parse(o.result);
    if (!r.ok) throw refusal(r);
    const mesh = { positions: o.positions, indices: o.indices, triFace: o.triFace };
    const c = meshCheck(mesh);
    return { ok: true, engine: id, method: 'approximate', ms: now() - t0, mesh, closed: c.closed, triangles: mesh.indices.length / 3, volume: c.volume,
      tol, angle, openEdges: c.openEdges, flippedEdges: c.flippedEdges, kernelWatertight: !!r.watertight };
  }

  /** opts.by = 'kernel': SMLib's own integral even when the exact measure is to be had (to compare the two). */
  function measure(solid, opts = {}) {
    const t0 = now(), s = entry(solid), acc = isNum(opts.accuracy) && opts.accuracy > 0 ? opts.accuracy : MEASURE_ACCURACY;
    const m = measureBest(s, acc, opts.by);
    const out = { ok: true, engine: id, method: m.method, ms: 0, volume: m.volume, area: m.area, centroid: m.centroid, by: m.by };
    // 'approximate' (SMLib's integral): accuracy = the integration setting that converged; tol = the body's tolerance (mm), within
    // which SMLib fits the trim curves it integrates over
    if (m.by === 'kernel') { out.accuracy = m.accuracy; out.asked = acc; out.tol = call('stats', s.h).tol; }
    out.ms = now() - t0;
    return out;
  }

  function topoOf(s) { if (!s.topo) s.topo = call('topology', s.h, true); return s.topo; }
  /** The topology without the per-face areas and per-edge lengths (integrals the kernel takes time over). */
  function topoLite(s) { return s.topo || s.lite || (s.lite = call('topology', s.h, false)); }
  function rowsOf(s) {
    if (!s.rows) {
      s.rows = toRows(topoOf(s));
      // a face that absorbed others answers to their names too (every piece of a split face carries its kernel name's list)
      if (s.aka) for (const r of s.rows.faces) { const a = s.aka.get(r.base); if (a && a.length) r.aka = a.slice(); }
    }
    return s.rows;
  }
  const akaFaces = (s, faces) => (s.aka ? faces.map((f) => { const a = s.aka.get(f.name); return a && a.length ? { ...f, aka: a.slice() } : f; }) : faces);
  function faces(solid) { const t0 = now(), r = rowsOf(entry(solid)); return { ok: true, engine: id, method: 'exact', ms: now() - t0, faces: r.faces }; }
  /** opts.seams = true also lists the kernel's seam edges (one face on both sides) and poles; they are not edges between faces. */
  function edges(solid, opts = {}) {
    const t0 = now(), r = rowsOf(entry(solid));
    return { ok: true, engine: id, method: 'exact', ms: now() - t0, edges: opts.seams ? r.edges.concat(r.seams) : r.edges };
  }

  function toStep() { if (!M) throw new KernelError('krn.err.not_ready', {}); throw unsupported('stepWrite'); }
  function fromStep() { if (!M) throw new KernelError('krn.err.not_ready', {}); throw unsupported('stepRead'); }

  function exportSolid(solid, opts = {}) {
    const s = entry(solid), as = Array.isArray(opts.as) ? opts.as : engine.caps.exports;
    const m = measureBest(s, MEASURE_ACCURACY), topo = topoLite(s);
    const out = { format: 'krn-solid', v: 1, engine: id, name: s.name, measured: { volume: m.volume, area: m.area, method: m.method, by: m.by } };
    if (as.includes('krn.smlib')) out['krn.smlib'] = { v: 1, vertices: topo.vertices, edges: topo.edges.map(({ c, t, v }) => ({ c, t, v })), faces: akaFaces(s, topo.faces.map(({ name, s: rec, out: o, loops }) => ({ name, s: rec, out: o, loops }))) };
    if (as.includes('krn.nurbs') && nurbs) {
      // refused in words inside the data when this solid cannot be written as cc-nurbs topology (a torus, a spline face …)
      // (phase 3: a solid with spline edges or free-form faces is written too — its edges as FITTED curves with their measured
      // distance from their faces in 'krn.nurbs'.fitted — and cc-nurbs says what it then is: 'surface' or 'approximate')
      try { out['krn.nurbs'] = toCcNurbs(nurbs, s.aka ? { ...topo, faces: akaFaces(s, topo.faces) } : topo, { name: s.name, tol: opts.tol }); } catch (e) { if (!(e instanceof Refused)) throw e; out.notes = { ...(out.notes || {}), 'krn.nurbs': e.why }; }
    }
    if (as.includes('mesh')) { const t = tessellate(solid, { tol: opts.tol }); if (t.closed) out.mesh = { positions: t.mesh.positions, indices: t.mesh.indices, tol: t.tol }; }
    return out;
  }

  function importSolid(data, opts = {}) {
    if (!M) throw new KernelError('krn.err.not_ready', {});
    const t0 = now();
    if (!data || data.format !== 'krn-solid') throw bad('data');
    const order = (Array.isArray(opts.prefer) ? opts.prefer : []).concat(engine.caps.imports).filter((f, i, a) => a.indexOf(f) === i && engine.caps.imports.includes(f));
    const via = order.find((f) => data[f]);
    if (!via) throw new KernelError('krn.err.no_format', {});
    const convert = (frames) => {
      try { return via === 'krn.smlib' || via === 'krn.topo' ? data[via] : fromCcNurbs(nurbs, data['krn.nurbs'], { frames }); }
      catch (e) { if (e instanceof Refused) throw new KernelError('krn.err.failed', { cause: e.why, vars: { via, ...e.vars } }); throw e; }
    };
    let plain = convert(null), r = null;
    // what the conversion had to do on the way in (phase 3) is said in the Result: formula edges fitted (the solid is then
    // 'approximate' here: spline geometry), spline edges cut at a seam, free-form faces
    const extra = { via, stitched: 0, trimTol: 0 };
    const said = () => { const h = plain.handover || null; if (h && (h.fitted || h.splineEdges || h.freeFaces || h.cuts)) { extra.fittedOnImport = h.fitted; if (h.fitted) extra.fitDev = h.fitDev; extra.splineEdgesIn = h.splineEdges + h.fitted; extra.freeFacesIn = h.freeFaces; if (h.cuts) extra.seamCuts = h.cuts; } };
    // A sphere face the kernel's trimming refuses on the frame it came on is offered again on other frames of the same sphere
    // (convert.sphereFrames says why and which); the first refusal is the one thrown when none is taken.
    const frames = new Map(), left = new Map();
    let first = null;
    for (let tries = 0; !r; tries++) {
      try { r = call('importSolid', { vertices: plain.vertices, edges: plain.edges, faces: plain.faces, ...(opts.seams === 'clear' ? { seams: 'clear' } : {}) }); }
      catch (e) {
        if (!first) first = e;
        const m = via === 'krn.nurbs' && e instanceof KernelError && e.vars && e.vars.cause === 'import_trim' && tries < 48 ? /^face (\d+)$/.exec((e.vars.vars || {}).where || '') : null;
        if (!m || !M) throw first;
        const k = Number(m[1]);
        if (!left.has(k)) left.set(k, sphereFrames(convert(null), k));
        const next = left.get(k).shift();
        if (!next) throw first;
        frames.set(k, next); plain = convert(frames);
      }
    }
    extra.stitched = r.stitched; extra.trimTol = r.tol;
    if (frames.size) extra.reframed = frames.size;
    if (r.reseamed) extra.reseamed = r.reseamed;
    said();
    const aka = new Map();
    for (const f of plain.faces) if (f && typeof f.name === 'string' && Array.isArray(f.aka) && f.aka.length) aka.set(f.name, f.aka.filter((x) => typeof x === 'string' && x && x !== f.name).slice(0, 64));
    const res = finish(t0, r.solid, data.name || '', opts, extra, aka);
    if (data.measured && isNum(data.measured.volume) && isNum(res.volume)) res.relDiff = Math.abs(res.volume - data.measured.volume) / Math.max(Math.abs(data.measured.volume), 1e-300);
    return res;
  }

  // ---------------------------------------------------------------------------------------------- features

  function edgeIndices(s, list, chain) {
    if (!Array.isArray(list) || !list.length) throw bad('edges');
    const rows = rowsOf(s), topo = topoOf(s), out = new Set();
    const size = Math.hypot(...[0, 1, 2].map((k) => Math.max(...topo.vertices.map((p) => p[k])) - Math.min(...topo.vertices.map((p) => p[k])))) || 1;
    for (const sel of list) {
      if (Number.isInteger(sel)) { if (!rows.edges.some((e) => e.index === sel)) throw bad('edges'); out.add(sel); continue; }
      if (typeof sel === 'string') { const e = rows.edges.find((x) => x.key === sel); if (!e) throw bad('edges'); out.add(e.index); continue; }
      if (sel && Array.isArray(sel.faces) && sel.faces.length === 2) {
        const want = sel.faces.slice().sort().join('|'), hit = rows.edges.filter((e) => e.faces.join('|') === want);
        if (!hit.length) throw bad('edges');
        for (const e of hit) out.add(e.index);
        continue;
      }
      if (sel && isVec(sel.at)) { const r = call('edgeAt', s.h, sel.at); if (!(r.distance <= 1e-6 * size) || !rows.edges.some((e) => e.index === r.edge)) throw bad('edges'); out.add(r.edge); continue; }
      throw bad('edges');
    }
    if (chain) for (const i of tangentChain(topo, rows, out)) out.add(i);
    return [...out];
  }
  function faceIndex(s, sel) {
    const rows = rowsOf(s);
    if (Number.isInteger(sel) && rows.faces[sel]) return sel;
    if (typeof sel === 'string') { const f = rows.faces.find((x) => x.name === sel); if (f) return f.index; }
    if (sel && isVec(sel.at)) return call('faceAt', s.h, sel.at).face;
    throw bad('open');
  }
  const curveList = (list, arg) => { if (!Array.isArray(list) || !list.length) throw bad(arg); return list.map((c) => { const n = nativeCurve(c); if (!n) throw bad(arg); return n; }); };

  function feature(name, solid, args = {}, opts = {}) {
    if (!M) throw new KernelError('krn.err.not_ready', {});
    if (!FEATURES.includes(name)) throw unsupported('features.' + name);
    const t0 = now(), tag = typeof args.name === 'string' && args.name ? args.name : name;
    if (name === 'fillet' || name === 'chamfer') {
      const s = entry(solid), size = name === 'fillet' ? args.radius : args.distance;
      if (!(isNum(size) && size > 0)) throw bad(name === 'fillet' ? 'radius' : 'distance');
      const idx = edgeIndices(s, args.edges, !!args.chain);
      if (args.radius2 !== undefined && args.radius2 !== null) {
        if (name !== 'fillet') throw bad('radius2');
        if (!(isNum(args.radius2) && args.radius2 > 0)) throw bad('radius2');
        if (typeof M.filletVar !== 'function') throw unsupported('features.fillet.radius2');
        return finish(t0, call('filletVar', s.h, idx, size, args.radius2, tag).solid, s.name, opts, { picked: idx.length, variable: true }, s.aka);
      }
      return finish(t0, call('fillet', s.h, idx, size, name === 'fillet' ? 1 : 0, tag).solid, s.name, opts, { picked: idx.length }, s.aka);
    }
    if (name === 'shell') {
      const s = entry(solid);
      if (!(isNum(args.thickness) && args.thickness !== 0)) throw bad('thickness');
      const open = (Array.isArray(args.open) ? args.open : []).map((f) => faceIndex(s, f));
      let r;
      try { r = call('shell', s.h, open, args.thickness, tag); } catch (e) {
        // (0.12 phase 3c, measured) SMLib's shell fails or passes on last-digit rounding when an edge of a cylinder or cone face
        // lies ON that face's seam — and its own fillet puts every round's seam on the round's edge. The same solid is then
        // built again from its exact topology with each such face's seam in the middle of the angle the face leaves free
        // (importSolid, seams: 'clear'; same surfaces, same edge curves, same names; nothing is moved or re-fitted) and shelled.
        // The Result says so (`reseamed`: the faces given another seam). When that fails too, the first refusal is the one thrown.
        if (!(e instanceof KernelError) || !e.vars || e.vars.cause !== 'shell_failed' || !M) throw e;
        const again = reseamedShell(s, open, args.thickness, tag);
        if (!again) throw e;
        return finish(t0, again.solid, s.name, opts, { extendedOffset: again.extendedOffset, reseamed: again.reseamed }, s.aka);
      }
      return finish(t0, r.solid, s.name, opts, { extendedOffset: r.extendedOffset }, s.aka);
    }
    if (name === 'offset') return offsetWhole(t0, entry(solid), args.distance, opts);
    if (name === 'extrude') {
      if (!isVec(args.direction)) throw bad('direction');
      if (!(isNum(args.distance) && args.distance > 0)) throw bad('distance');
      return finish(t0, call('extrude', curveList(args.profile, 'profile'), args.direction, args.distance, tag).solid, tag, opts);
    }
    if (name === 'revolve') {
      if (!isVec(args.base)) throw bad('base');
      if (!isVec(args.axis)) throw bad('axis');
      const angle = args.angle === undefined ? 2 * Math.PI : args.angle;
      if (!(isNum(angle) && angle > 0)) throw bad('angle');
      return finish(t0, call('revolve', curveList(args.profile, 'profile'), args.base, args.axis, angle, tag).solid, tag, opts);
    }
    if (name === 'sweep') return finish(t0, call('sweep', curveList(args.profile, 'profile'), curveList(args.path, 'path'), tag).solid, tag, opts);
    // loft
    if (!Array.isArray(args.sections) || args.sections.length < 2) throw bad('sections');
    const degree = args.degree === undefined ? 1 : args.degree;
    if (![1, 2, 3].includes(degree)) throw bad('degree');
    return finish(t0, call('loft', args.sections.map((sec) => curveList(sec, 'sections')), degree, tag).solid, tag, opts);
  }

  /**
   * 0.12 phase 3c. The solid moved by a rigid motion, or mirrored. matrix: 16 numbers row by row, its 3 × 3 part orthonormal.
   * A rigid motion is the kernel's own transform of a copy (names stay). A reflection has no kernel call that keeps a solid a
   * solid: the solid's exact topology is mirrored record by record (convert.movedTopology) and built again by importSolid; a
   * solid with spline edges or free-form faces is refused (krn.err.unsupported, cap 'transform.mirror'). opts.suffix: added to
   * every face name.
   */
  function transform(solid, matrix, opts = {}) {
    const t0 = now(), s = entry(solid), suffix = typeof opts.suffix === 'string' ? opts.suffix : '';
    try { movedTopology({ vertices: [], edges: [], faces: [] }, matrix); } catch (e) { if (e instanceof Refused) throw bad('matrix'); throw e; }
    const Mx = matrix, R = [[Mx[0], Mx[1], Mx[2]], [Mx[4], Mx[5], Mx[6]], [Mx[8], Mx[9], Mx[10]]];
    const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
    const aka = new Map();
    if (s.aka) for (const [k, v] of s.aka) aka.set(k + suffix, v.map((x) => x + suffix));
    if (det > 0) {
      // the world's x and y axes go to the matrix's first two columns, the origin to its last
      const r = call('move', s.h, [Mx[3], Mx[7], Mx[11]], [Mx[0], Mx[4], Mx[8]], [Mx[1], Mx[5], Mx[9]]);
      if (suffix) { try { call('topology', r.solid, false).faces.forEach((f, i) => call('setFaceName', r.solid, i, (f.name || '') + suffix)); } catch (e) { if (M) { try { M.dispose(r.solid); } catch (_) { /* gone */ } } throw e; } }
      return finish(t0, r.solid, s.name, opts, {}, aka);
    }
    const topo = topoLite(s);
    let plain;
    try { plain = movedTopology({ vertices: topo.vertices, edges: topo.edges, faces: akaFaces(s, topo.faces) }, matrix, suffix); } catch (e) { if (e instanceof Refused) throw unsupported('transform.mirror'); throw e; }
    const r = call('importSolid', { vertices: plain.vertices, edges: plain.edges.map(({ c, t, v }) => ({ c, t, v })), faces: plain.faces });
    return finish(t0, r.solid, s.name, opts, { via: 'krn.smlib', trimTol: r.tol }, aka);
  }

  /**
   * The whole solid offset by d (mm, + out / − in), sharp corners. The kernel's shell with NO opened face gives the solid and its
   * offset copy (faces tagged `~off.outer:` / `~off.inner:`); the offset faces alone are built again (turned over when d < 0).
   * Checked before it is handed out: one offset face for every face, none turned over (a shrink past the middle does that), and no
   * sampled point of the result nearer the source's faces than |d| (a result that cuts through itself does that). The volume
   * must grow (d > 0) or shrink and stay above zero.
   */
  function offsetWhole(t0, s, d, opts) {
    if (!(isNum(d) && d !== 0)) throw bad('distance');
    const no = (why) => new KernelError('krn.err.failed', { cause: 'offset_' + why, vars: {} });
    const TAG = '~off', src = topoLite(s);
    let raw;
    try { raw = call('shell', s.h, [], -d, TAG); } catch (e) {
      if (!(e instanceof KernelError) || !e.vars || e.vars.cause !== 'shell_failed' || !M) throw e;
      raw = reseamedShell(s, [], -d, TAG);
      if (!raw) throw no('kernel');
    }
    let tp;
    try { tp = call('topology', raw.solid, false); } finally { if (M) call('dispose', raw.solid); }
    const prefix = `${TAG}.${d > 0 ? 'outer' : 'inner'}:`, turn = d > 0 ? 1 : -1;
    const off = tp.faces.filter((f) => f.name.startsWith(prefix)).map((f) => ({ name: f.name.slice(prefix.length), s: f.s, out: f.out * turn, loops: turn > 0 ? f.loops : f.loops.map((l) => l.map((c) => -c).reverse()) }));   // turned over: its loops run the other way
    // nothing but the source's faces and their offset copies: a new rim or blend face means the kernel could not keep the shape
    if (off.length !== src.faces.length || tp.faces.length !== 2 * src.faces.length) throw no('faces');
    const left = new Map();
    for (const f of src.faces) { if (!left.has(f.name)) left.set(f.name, []); left.get(f.name).push(f); }
    for (const f of off) {
      const list = left.get(f.name), k = list ? list.findIndex((g) => g.s.kind === f.s.kind && sameFacing(g, f, 1)) : -1;
      if (k < 0) throw no('faces');
      list.splice(k, 1);
    }
    // only the offset faces' own edges and corners go back in: the source's are still in the topology, and its seam can be a
    // curve on a surface, which the import does not read
    const usedE = [...new Set(off.flatMap((f) => f.loops.flat().map((c) => Math.abs(c) - 1)))].sort((x, y) => x - y);
    const usedV = [...new Set(usedE.flatMap((i) => tp.edges[i].v))].sort((x, y) => x - y);
    const eAt = new Map(usedE.map((i, k) => [i, k + 1])), vAt = new Map(usedV.map((i, k) => [i, k]));
    const edges = usedE.map((i) => ({ ...tp.edges[i], v: tp.edges[i].v.map((v) => vAt.get(v)) }));
    const vertices = usedV.map((i) => tp.vertices[i]);
    for (const f of off) f.loops = f.loops.map((l) => l.map((c) => Math.sign(c) * eAt.get(Math.abs(c) - 1)));
    // The kernel writes round edges as fitted splines and carries rounding noise (1e-15 where a value is 0), and its own import is
    // particular about both: a seam line a hair off its seam is cut there, a noise-free frame can fail to stitch. So the data is
    // offered as true circles with the noise taken off first, then with less changed. Whatever builds is checked below.
    let h = null;
    const circled = edges.map((e) => (e.c.kind === 'nurbs' ? exactCircle(e, tp.faces) || e : e));
    const clean = (c) => (c.kind === 'nurbs' ? c : tidy(c));
    for (const [round, quiet, seat, clear] of [[true, true, true], [true, false, true], [true, true, false], [true, false, false], [false, false, false], [true, true, true, true], [true, false, true, true]]) {
      const base = { vertices, edges: round ? circled : edges };
      const put = seat ? seated(base.vertices, base.edges, off) : base;
      const data = {
        vertices: quiet ? put.vertices.map(tidy) : put.vertices,
        edges: put.edges.map(({ c, t, v }) => ({ c: quiet ? clean(c) : c, t, v })),
        faces: quiet ? off.map((f) => (f.s.kind === 'nurbs' ? f : { ...f, s: tidy(f.s) })) : off,
        ...(clear ? { seams: 'clear' } : {}),
      };
      try { h = call('importSolid', data).solid; break; }
      catch (e) { if (!(e instanceof KernelError) || e.code === 'krn.err.not_ready' || (e.vars && e.vars.cause === 'engine_crash')) throw e; }
    }
    if (h === null) throw no('faces');
    let res;
    try { res = finish(t0, h, s.name, opts, { offset: d }, s.aka); } catch (e) { if (e instanceof KernelError && e.vars && e.vars.cause === 'not_solid') throw no('empty'); throw e; }
    try {
      const v0 = measureBest(s, MEASURE_ACCURACY).volume, v = measureBest(entry(res.solid), MEASURE_ACCURACY).volume;
      if (!(v > 0 && (d > 0 ? v > v0 : v < v0))) throw no('empty');
      const got = call('topology', entry(res.solid).h, false), mesh = tessellate(res.solid, {}).mesh, P = mesh.positions;
      const pts = got.vertices.concat(got.faces.map((f) => f.at));
      const step = Math.max(1, Math.floor(P.length / 3 / 1500));
      for (let i = 0; i < P.length / 3; i += step) pts.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      const slack = Math.max(1e-3, Math.abs(d) * 1e-6);
      for (const p of pts) if (call('faceAt', s.h, p).distance < Math.abs(d) - slack) throw no('cuts');
    } catch (e) { if (M) { try { drop(entry(res.solid)); } catch (_) { /* gone */ } } throw e; }
    return res;
  }

  /** The shell of a copy of `s` built again with clear seams (see feature 'shell'); null when the copy cannot be made or shelled. */
  function reseamedShell(s, open, thickness, tag) {
    const topo = topoLite(s), rows = rowsOf(s);
    let h2 = null;
    try {
      const im = call('importSolid', { vertices: topo.vertices, edges: topo.edges.map(({ c, t, v }) => ({ c, t, v })), faces: topo.faces.map(({ name, s: rec, out: o, loops }) => ({ name, s: rec, out: o, loops })), seams: 'clear' });
      h2 = im.solid;
      if (!im.reseamed) return null;                      // nothing was on a seam that could be moved: the same solid again
      // the opened faces in the copy: the face under each one's own point, which must carry the same name
      const names = call('topology', h2, false).faces.map((f) => f.name), open2 = [];
      for (const i of open) {
        const row = rows.faces.find((f) => f.index === i), k = row ? call('faceAt', h2, row.at).face : -1;
        if (!(k >= 0) || names[k] !== topo.faces[i].name) return null;
        open2.push(k);
      }
      const r = call('shell', h2, open2, thickness, tag);
      return { solid: r.solid, extendedOffset: r.extendedOffset, reseamed: im.reseamed };
    } catch (e) { if (!(e instanceof KernelError) || e.code === 'krn.err.not_ready') throw e; return null; }
    finally { if (h2 !== null && M) { try { M.dispose(h2); } catch (_) { /* gone with the instance */ } } }
  }

  /**
   * MW.1192. The solid repaired by the kernel's own healer (SmApiHealBrep), run on a copy: the body keeps its exact surfaces and
   * edges (rounds and shells stay as built). Result { solid, report }; the kernel's healer takes no distance, so none is read
   * (`joinDist` is absent from the report; opts.join is refused, krn.err.args). Counts come from reading the body before and after
   * (free edges, faces, edges, vertices, validity, volume). A repair the kernel refuses is krn.err.failed with its status, the
   * solid untouched; one that ends invalid or with less than half the volume is krn.err.failed (cause 'invalid' | 'half') and the
   * copy is freed. A body the repair left as it was is handed back as the same solid. A build without the call: krn.err.no_heal.
   */
  function heal(solid, opts = {}) {
    if (!M) throw new KernelError('krn.err.not_ready', {});
    if (typeof M.heal !== 'function') throw new KernelError('krn.err.no_heal', {});
    if (opts && opts.join !== undefined && opts.join !== null) throw bad('join');
    const t0 = now(), s = entry(solid);
    const b = measureBest(s, MEASURE_ACCURACY, opts.measureBy);
    const r = call('heal', s.h);
    const nh = r.solid, fail = (cause) => { try { M.dispose(nh); } catch (_) { /* gone */ } return new KernelError('krn.err.failed', { cause, vars: { status: r.status || 0, report: null } }); };
    const B = r.before, A = r.after;
    if (!A.valid) throw fail('invalid');
    const same = A.stats.faces === B.stats.faces && A.stats.edges === B.stats.edges && A.stats.vertices === B.stats.vertices && A.freeEdges === B.freeEdges && B.valid;
    const report = { freeBefore: B.freeEdges, freeAfter: A.freeEdges, validBefore: !!B.valid, validAfter: !!A.valid, facesBefore: B.stats.faces, facesAfter: A.stats.faces,
      edgesBefore: B.stats.edges, edgesAfter: A.stats.edges, verticesBefore: B.stats.vertices, verticesAfter: A.stats.vertices,
      sewn: Math.max(0, B.freeEdges - A.freeEdges), facesDropped: Math.max(0, B.stats.faces - A.stats.faces), verticesMerged: Math.max(0, B.stats.vertices - A.stats.vertices),
      volumeBefore: b.volume, status: r.status, method: 'exact' };
    if (same) {
      // nothing to repair: the body is handed back as it came, the copy freed
      call('dispose', nh);
      report.volumeAfter = b.volume;
      return { ok: true, engine: id, method: s.topo || A.stats.analytic ? 'exact' : 'approximate', solid, volume: b.volume, area: b.area, centroid: b.centroid, measured: { by: b.by, method: b.method }, faces: A.stats.faces, edges: A.stats.edges, vertices: A.stats.vertices, shells: A.stats.shells, genus: A.stats.shells - A.stats.euler / 2, changed: false, report, ms: now() - t0 };
    }
    let out;
    try { out = finish(t0, nh, s.name, opts, { changed: true }, s.aka); } catch (e) { throw e; }
    report.volumeAfter = out.volume;
    if (isNum(out.volume) && isNum(b.volume) && b.volume > 0 && out.volume < b.volume / 2) { call('dispose', out.solid.n !== undefined ? entry(out.solid).h : nh); solids.delete(out.solid.n); throw new KernelError('krn.err.failed', { cause: 'half', vars: { status: r.status || 0, report } }); }
    if (out.method !== 'exact') report.method = 'surface';
    out.report = report;
    return out;
  }

  function dispose(solid) {
    if (solid === undefined) { if (M) for (const s of [...solids.values()]) drop(s); solids.clear(); return; }
    drop(entry(solid));
  }

  return engine;
}

/** What `node tools/kernel/test.mjs --engine <module>` asks a module for is `create()`; a host module wraps this with its loader. */
export const create = createSmlibEngine;

// ------------------------------------------------------------------------------------------------ helpers

const tidy = (v) => (typeof v === 'number' ? (Math.abs(v) < 1e-12 ? 0 : v) : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v);

/**
 * Each corner put exactly on the surfaces of its own offset faces (the kernel leaves it up to 2e-7 mm off where a round face runs
 * tangent into a flat one, more than its own import takes), and the lines and curve ends made to meet the corner. A corner that
 * would move more than 1e-4 mm is left alone.
 */
function seated(vertices, edges, faces) {
  const on = vertices.map(() => new Set());
  for (const f of faces) for (const loop of f.loops) for (const ce of loop) for (const v of edges[Math.abs(ce) - 1].v) on[v].add(f.s);
  const onto = (p, s) => {
    if (s.kind === 'plane') { const n = unit3(s.n); return along3(p, n, dot3(sub3(s.o, p), n)); }
    if (s.kind === 'sphere') return along3(s.o, unit3(sub3(p, s.o)), s.r);
    if (s.kind !== 'cylinder') return p;
    const z = unit3(s.z), a = along3(s.o, z, dot3(sub3(p, s.o), z));
    return along3(a, unit3(sub3(p, a)), s.r);
  };
  const moved = vertices.map((p, i) => {
    let q = p;
    const list = [...on[i]].sort((a, b) => (a.kind === 'plane') - (b.kind === 'plane'));   // planes last: they land exactly
    for (let k = 0; k < 8; k++) for (const s of list) q = onto(q, s);
    return len3(sub3(q, p)) <= 1e-4 ? q : p;
  });
  return {
    vertices: moved,
    edges: edges.map((e) => {
      if (!on[e.v[0]].size) return e;
      const a = moved[e.v[0]], b = moved[e.v[1]];
      if (e.c.kind === 'line') { const l = len3(sub3(b, a)); return l > 0 ? { ...e, c: { ...e.c, p: a, d: unit3(sub3(b, a)) }, t: [0, l] } : e; }
      if (e.c.kind !== 'nurbs' || e.c.w) return e;
      const cps = e.c.cps.slice(), n = cps.length;
      for (let k = 0; k < 3; k++) { cps[k] = a[k]; cps[n - 3 + k] = b[k]; }
      return { ...e, c: { ...e.c, cps } };
    }),
  };
}

/** A point of a `nurbs` curve record (flat cps, optional weights) at parameter u (de Boor). */
function nurbsAt(c, u) {
  const p = c.degree, K = c.knots, n = c.cps.length / 3;
  let k = p;
  while (k < n - 1 && u >= K[k + 1]) k++;
  const d = [];
  for (let j = 0; j <= p; j++) { const i = k - p + j, w = c.w ? c.w[i] : 1; d.push([c.cps[3 * i] * w, c.cps[3 * i + 1] * w, c.cps[3 * i + 2] * w, w]); }
  for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
    const i = k - p + j, den = K[i + p - r + 1] - K[i], a = den ? (u - K[i]) / den : 0;
    d[j] = d[j].map((v, q) => (1 - a) * d[j - 1][q] + a * v);
  }
  return [d[p][0] / d[p][3], d[p][1] / d[p][3], d[p][2] / d[p][3]];
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const unit3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const along3 = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];

/**
 * The kernel writes the round edges of an offset as fitted splines. Such an edge that is really a circle (or an arc) is given back
 * as one: found from the samples, then taken from the exact faces beside it (a plane's normal and height, a cylinder's axis and
 * radius), so it carries no fitting error. → the edge with a circle record, or null when it is not a circle.
 */
function exactCircle(edge, faces) {
  const [t0, t1] = edge.t, N = 48;
  const pts = Array.from({ length: N + 1 }, (_, i) => nurbsAt(edge.c, t0 + ((t1 - t0) * i) / N));
  const A = pts[0], B = pts[N / 3 | 0], C = pts[(2 * N) / 3 | 0];
  const ab = sub3(B, A), ac = sub3(C, A), n0 = cross3(ab, ac), nn = dot3(n0, n0);
  if (!(nn > 1e-18 * dot3(ab, ab) * dot3(ac, ac))) return null;
  const u = cross3(n0, ab), v = cross3(ac, n0);
  let c = along3(along3(A, u, dot3(ac, ac) / (2 * nn)), v, dot3(ab, ab) / (2 * nn)), n = unit3(n0), r = len3(sub3(A, c));
  const beside = (edge.faces || []).map((i) => faces[i] && faces[i].s).filter(Boolean);
  const parallel = (a, b) => len3(cross3(unit3(a), unit3(b))) < 1e-5;
  for (const s of beside) if (s.kind === 'plane' && parallel(s.n, n)) {
    const m = unit3(s.n), k = dot3(m, n) < 0 ? -1 : 1;
    n = [m[0] * k, m[1] * k, m[2] * k];
    c = along3(c, m, dot3(sub3(s.o, c), m));
  }
  for (const s of beside) if (s.kind === 'cylinder' && parallel(s.z, n)) {
    const z = unit3(s.z), on = along3(s.o, z, dot3(sub3(c, s.o), z));
    if (len3(sub3(on, c)) < 1e-4 && Math.abs(s.r - r) < 1e-4) { c = on; r = s.r; }
  }
  for (const p of pts) { const d = sub3(p, c); if (Math.abs(dot3(d, n)) > 1e-4 || Math.abs(len3(d) - r) > 1e-4) return null; }
  const x = unit3(sub3(sub3(A, c), [n[0] * dot3(sub3(A, c), n), n[1] * dot3(sub3(A, c), n), n[2] * dot3(sub3(A, c), n)])), y = cross3(n, x);
  let turn = 0, prev = 0;
  for (let i = 1; i <= N; i++) { const d = sub3(pts[i], c); let a = Math.atan2(dot3(d, y), dot3(d, x)); let step = a - prev; while (step <= -Math.PI) step += 2 * Math.PI; while (step > Math.PI) step -= 2 * Math.PI; turn += step; prev = a; }
  if (!(turn > 0)) return null;
  const full = edge.v[0] === edge.v[1];
  return { ...edge, c: { kind: 'circle', c, x, y, a: r, b: r }, t: [0, full ? 2 * Math.PI : turn] };
}

/** Is the mesh a closed, consistently wound surface, and what volume does it hold? Every edge must be used by exactly two
 *  triangles, once each way. openEdges: edges not used twice; flippedEdges: edges used twice the same way (a triangle wound
 *  against its neighbour). volume: the signed volume (positive when the triangles face outward). */
export function meshCheck({ positions: P, indices: I }) {
  const use = new Map(), n = P.length / 3;
  let volume = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    volume += (P[a * 3] * (P[b * 3 + 1] * P[c * 3 + 2] - P[b * 3 + 2] * P[c * 3 + 1])
      - P[a * 3 + 1] * (P[b * 3] * P[c * 3 + 2] - P[b * 3 + 2] * P[c * 3])
      + P[a * 3 + 2] * (P[b * 3] * P[c * 3 + 1] - P[b * 3 + 1] * P[c * 3])) / 6;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u * n + v; use.set(k, (use.get(k) || 0) + 1); }
  }
  let open = 0, flipped = 0;
  for (const [k, cnt] of use) {
    const u = Math.floor(k / n), v = k - u * n, back = use.get(v * n + u) || 0;
    if (back && u > v) continue;                       // an edge used both ways is counted once, from its lower corner
    if (cnt + back !== 2) open++; else if (cnt !== 1) flipped++;
  }
  return { closed: open === 0 && flipped === 0 && I.length > 0, volume, openEdges: open, flippedEdges: flipped };
}

/** The edges that continue the picked ones tangentially (lines, circles and ellipses only; a spline edge ends a chain). */
function tangentChain(topo, rows, picked) {
  const tangentAt = (e, atStart) => {
    const c = e.c; if (!c) return null;
    if (c.kind === 'line') return c.d;
    if (c.kind === 'circle' || c.kind === 'ellipse') { const t = atStart ? e.t[0] : e.t[1], s = -c.a * Math.sin(t), q = c.b * Math.cos(t); const v = [0, 1, 2].map((k) => s * c.x[k] + q * c.y[k]), l = Math.hypot(...v); return l > 0 ? v.map((x) => x / l) : null; }
    return null;
  };
  const real = new Set(rows.edges.map((e) => e.index)), atVertex = new Map();
  topo.edges.forEach((e, i) => { if (!real.has(i)) return; for (const v of new Set(e.v)) { if (!atVertex.has(v)) atVertex.set(v, []); atVertex.get(v).push(i); } });
  const out = new Set(picked), todo = [...picked];
  while (todo.length) {
    const i = todo.pop(), e = topo.edges[i];
    if (e.v[0] === e.v[1]) continue;                       // a closed edge is its own chain
    for (const end of [0, 1]) {
      const d = tangentAt(e, end === 0); if (!d) continue;
      for (const j of atVertex.get(e.v[end]) || []) {
        if (out.has(j)) continue;
        const o = topo.edges[j]; if (o.v[0] === o.v[1]) continue;
        const od = tangentAt(o, o.v[0] === e.v[end]); if (!od) continue;
        if (Math.abs(Math.abs(d[0] * od[0] + d[1] * od[1] + d[2] * od[2]) - 1) < 1e-10) { out.add(j); todo.push(j); }
      }
    }
  }
  return out;
}

export { toRows, uniqueFaceNames };
export * as curves from './curves.js';
export { seamless, immaterialEdges, sameSurface, toCcNurbs, fromCcNurbs, Refused } from './convert.js';
