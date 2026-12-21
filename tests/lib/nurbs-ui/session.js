/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs-ui speaks keys (nurbs.ui.*, nurbs.cmd.*, nurbs.err.*); the host's t() words them. */
/**
 * session.js — cc-nurbs-ui (0.8 round 3, session model_PART_3; SU.747b mount): what a host's Surfaces panel does between a click and
 * cc-nurbs' tools.run, with no DOM, so every host (ModelCraft, PartCraft, SuperCad Studio) behaves the same and Node tests it. The geometry
 * and the numbers stay in lib/nurbs; this file only turns picks + typed options into a command's arguments and keeps the patch set's history.
 *
 *   new Session(N, { doc, onChange }) — N = the host's copy of cc-nurbs (`import * as N from './nurbs/index.js'`)
 *     .doc                          the patch set now (cc-nurbs doc.js shape)
 *     .start(cmdId) / .cancel()     a command collects picks; .cmd, .picks, .need() → { kind, n, have } of what is still missing (null = ready)
 *     .pick(ref)                    ref = { id, sub? } (sub: an edge u0|u1|v0|v1 of a surface, start|end of a curve); false when it does not fit;
 *                                   a solid is picked by its own id or by any of its faces (0.9 DC.54)
 *     .env                          what the commands run with: env.manifold = the mesh engine for solid Booleans (the host loads it)
 *     .extra()                      the kind a command takes any number of (solid.make: surfaces; none picked = all of them) or null
 *     .setPoints(pts)               the points a curve.points / curve.cvs command is made from ([[x, y, z] mm, …])
 *     .fields() → [{ name, kind: number|int|continuity|vec3|bool|frame|dir, value }]   the command's options as form fields
 *     .setOption(name, text)        → null | { key, vars } (a key for the host's t(): the field's error)
 *     .run(label) → { ok, ids, report, error? { key, vars } }   one history step per run (the doc is replaced, never changed)
 *     .remove(id) · .rename(id, name) · .setHidden(id, on) · .importDoc(doc) (merge another patch set's items, new ids, with their
 *     trims and solids) · .removeSolid(id, { faces }) (the group, or the group and its faces)
 *     .undo() / .redo() → label | null · .canUndo / .canRedo · .load(doc) (a file opened: history cleared) · .clear()
 *   argsFor(cmdId, picks, opts) → the tools.run arguments (exported for tests)
 *   needsOf(N, cmdId, picks) → the first unmet need, or null
 */

const MAX_HISTORY = 100;
const EDGE = /^[uv][01]$/;
const END = /^(start|end)$/;
const FORMULA_TEXT = ['x', 'y', 'z', 't0', 't1', 'names'];   // MW.424: Curve from formulas: boxes that keep text
const LOFT_EDGE = ['tangent', 'curvature'];   // MW.408: the loft end conditions that meet a surface edge
export const ALONG = ['x', 'y', 'z', '-x', '-y', '-z', 'view', 'typed'];   // MW.409
export const LOFT_KINDS = ['free', 'normal', 'direction', 'tangent', 'curvature'];

/** What each pick slot of a command is: the kind of thing and, for edges and ends, that a sub-part is needed. */
function slots(N, cmdId, opts = null) {
  const cmd = N.tools.COMMANDS[cmdId];
  if (!cmd) return [];
  const out = [];
  for (const need of cmd.needs) {
    if (need.kind === 'points') continue;
    const kind = need.kind === 'edge' ? 'surface' : need.kind === 'end' ? 'curve' : need.kind;   // curve | surface | solid
    for (let i = 0; i < need.n; i++) out.push({ kind, sub: need.kind === 'edge' ? 'edge' : need.kind === 'end' ? 'end' : null });
  }
  // MW.408: a loft end that meets a surface asks for that surface's edge, first the start's, then the end's
  if (cmdId === 'surface.loft' && opts) for (const side of ['start', 'end']) if (LOFT_EDGE.includes(opts[side + 'Kind']) && Number(opts[side + 'Strength']) !== 0) out.push({ kind: 'surface', sub: 'edge', side });
  return out;
}

export function needsOf(N, cmdId, picks, points = null, opts = null) {
  const cmd = N.tools.COMMANDS[cmdId];
  if (!cmd) return null;
  const pn = cmd.needs.find((n) => n.kind === 'points');
  if (pn && !(points && points.length >= pn.n)) return { kind: 'points', n: pn.n, have: points ? points.length : 0 };
  const sl = slots(N, cmdId, opts);
  if (picks.length < sl.length) { const s = sl[picks.length]; return { kind: s.sub || s.kind, n: sl.length, have: picks.length }; }
  return null;
}

/** tools.run arguments from the picks, in the order the person picked them (tools.js § run reads these names). */
export function argsFor(cmdId, picks, opts = {}) {
  const a = { ...opts };
  const id = (i) => picks[i] && picks[i].id;
  const sub = (i) => picks[i] && picks[i].sub;
  switch (cmdId) {
    case 'curve.points': case 'curve.cvs': case 'curve.path': case 'curve.arc3': case 'curve.line': case 'curve.onSurface': break;
    case 'curve.offsetSurface': Object.assign(a, { curves: [id(0)], surfaces: [id(1)] }); break;   // MW.755
    case 'curve.match': Object.assign(a, { curve: id(0), end: sub(0), target: id(1), targetEnd: sub(1) }); break;
    case 'curve.blend': Object.assign(a, { a: id(0), endA: sub(0), b: id(1), endB: sub(1) }); break;
    case 'surface.network': {
      const k = Math.max(2, Math.min(picks.length - 2, Number.isInteger(a.profiles) ? a.profiles : Math.floor(picks.length / 2)));
      Object.assign(a, { profiles: picks.slice(0, k).map((p) => p.id), guides: picks.slice(k).map((p) => p.id) });
      delete a.curves; break;
    }
    case 'surface.match': Object.assign(a, { surface: id(0), edge: sub(0), target: id(1), targetEdge: sub(1) }); break;
    case 'surface.blend': Object.assign(a, { a: id(0), edgeA: sub(0), b: id(1), edgeB: sub(1) }); break;
    case 'surface.loft': {   // MW.408: Start / End choices become { kind, dir, strength, surface, edge }; the edges are the picks after the two curves
      const edges = picks.slice(2);
      let at = 0;
      for (const side of ['start', 'end']) {
        const kind = a[side + 'Kind'] || 'free', e = LOFT_EDGE.includes(kind) && Number(a[side + 'Strength']) !== 0 ? edges[at++] : null;
        a[side] = { kind, dir: a[side + 'Dir'], strength: a[side + 'Strength'], ...(e ? { surface: e.id, edge: e.sub } : {}) };
        delete a[side + 'Kind']; delete a[side + 'Dir']; delete a[side + 'Strength'];
      }
      a.curves = picks.slice(0, 2).map((p) => p.id); break;
    }
    case 'surface.trimCurve': Object.assign(a, { surface: id(0), curve: id(1) }); break;
    case 'curve.project': case 'curve.pull': Object.assign(a, { curves: picks.filter((p) => p.kind === 'curve').map((p) => p.id), surfaces: picks.filter((p) => p.kind === 'surface').map((p) => p.id) }); break;   // MW.409: the first curve and surface, then any number more of either
    case 'surface.unroll': case 'surface.wrapBack': Object.assign(a, { surface: id(0), curves: picks.slice(1).map((p) => p.id) }); break;   // MW.285
    case 'surface.trimRect': case 'surface.trimCircle': case 'surface.untrim': case 'surface.reverseNormal': case 'surface.isocurve': case 'surface.fair': a.surface = id(0); break;
    case 'surface.extend': Object.assign(a, { surface: id(0), edge: sub(0) }); break;
    case 'surface.offset': case 'surface.rebuild': case 'surface.insertKnot': case 'surface.elevate': case 'surface.net': case 'surface.net_check': case 'surface.remove_spare_knots': a.surface = id(0); break;
    case 'solid.box': case 'solid.cylinder': case 'solid.sphere': break;
    case 'solid.make': case 'curve.edges': a.surfaces = picks.map((p) => p.id); break;
    case 'solid.union': case 'solid.subtract': case 'solid.intersect': Object.assign(a, { a: id(0), b: id(1) }); break;
    case 'solid.fillet': Object.assign(a, { a: id(0), b: id(1) }); fillSize(a); break;
    case 'solid.fillet_edges': a.faces = picks.map((p) => p.id); fillSize(a); break;
    case 'solid.thicken': a.surface = id(0); break;
    case 'solid.ungroup': a.solid = id(0); break;
    case 'scan.fit': case 'scan.solid': break;
    default: a.curves = picks.map((p) => p.id);
  }
  return a;
}

/** MW.413: the Size choice (radius | points | width) decides which of the radius options the command gets. */
function fillSize(a) {
  if (a.size === undefined) return;   // a call that never heard of Size is left as it was
  const size = a.size || 'radius';
  delete a.size;
  if (size !== 'points') delete a.points; else if (Array.isArray(a.points)) a.points = a.points.map((q) => ({ t: q.t, radius: q.radius, ...(Number.isInteger(q.joint) ? { joint: q.joint } : {}) }));
  if (size !== 'width') a.width = 0;
  if (size === 'width') a.radius2 = 0;
  if (size !== 'points') delete a.law;
}

/** MW.421: Blend curve offers G0 to G4 (the second end may be 'same'); every other command stays at G0 to G2. */
export function continuityChoices(cmd, name) {
  if (cmd !== 'curve.blend') return ['G0', 'G1', 'G2'];
  return name === 'continuityB' ? ['same', 'G0', 'G1', 'G2', 'G3', 'G4'] : ['G0', 'G1', 'G2', 'G3', 'G4'];
}

/** The kind of form field an option is, from its default value and its name. */
function fieldKind(name, v) {
  if (name === 'size') return 'size';   // MW.413: Fillet: Radius | Radius at points | Constant width
  if (name === 'law') return 'law';   // MW.413: Smooth | Straight between the radius points
  if (name === 'continuity' || name === 'continuityB' || /^continuity[1-4]$/.test(name)) return 'continuity';   // MW.348: Patch: one for each of its four edges
  if (name === 'frame') return 'frame';
  if (name === 'along') return 'along';   // MW.409: Project curve: X, Y, Z, the view or typed
  if (name === 'startKind' || name === 'endKind') return 'endkind';   // MW.408: Loft: how the surface leaves the first / last section
  if (name === 'section') return 'section';   // MW.410: Fillet: circular | conic | curvature
  if (name === 'by' && typeof v === 'string') return 'sizeby';   // MW.1035: Rebuild surface: size as control points | spans
  if (name === 'method') return 'method';   // MW.259: Rebuild curve: by count | to a tolerance
  if (name === 'match') return 'match';   // DC.131: Tween: by parameter | by length
  if (name === 'startTo' || name === 'endTo') return 'endpick';   // MW.755: the other curve's end to begin / finish at
  if (name === 'startMatch' || name === 'endMatch') return 'endmatch';   // MW.755: G0 position | G1 position and direction | G2 and curvature (MW.810)
  if (name === 'dir' && typeof v === 'string') return 'dir';
  if (typeof v === 'boolean') return 'bool';
  if (Array.isArray(v) && v.length === 3) return 'vec3';
  if (Array.isArray(v) && v.length === 2) return 'pair';
  if (['degree', 'times', 'by', 'count', 'copies', 'nu', 'nv', 'du', 'dv', 'maxPatches', 'passes'].includes(name)) return 'int';
  return 'number';
}
const LIMITS = { smoothTol: [1e-4, 1000], startStrength: [0, 100], endStrength: [0, 100], radius: [0.001, 1e6], radius2: [0, 1e6], distance2: [0, 1e6], width: [0.001, 1e6], rho: [0.05, 0.95], thickness: [0.001, 1e6], second: [0, 1e6], height: [0.001, 1e6], u0: [0, 1], u1: [0, 1], v0: [0, 1], v1: [0, 1], u: [0, 1], v: [0, 1], r: [0.001, 0.5], degree: [1, 15], times: [1, 15], by: [1, 10], count: [2, 1000], nu: [2, 1000], nv: [2, 1000], du: [1, 15], dv: [1, 15], at: [0, 1], tol: [1e-6, 1000], minShare: [0.0005, 0.5], maxPatches: [1, 200], passes: [1, 500], gap: [1e-4, 1000], angle: [-360, 360] };

export class Session {
  constructor(N, { doc = null, onChange = () => {} } = {}) {
    this.N = N; this.onChange = onChange;
    this.doc = doc ? N.doc.cleanDoc(doc) : N.doc.newDoc();
    this.past = []; this.future = [];
    this.cmd = null; this.picks = []; this.points = null; this.opts = {};
    this.env = {};
    this.external = () => 0;   // MW.739: how many curves the host has picked for Join beside the set's own (its edges, sketch curves)
  }
  extra() { return this.cmd ? this.N.tools.COMMANDS[this.cmd].more || null : null; }
  // ---- MW.772: picked control points of one surface; they are a view's state, not part of the patch set
  /** { id, list: [[i, j]] } while the picks still name points of the set, else null. */
  get poles() {
    const p = this._poles, it = p && this.doc.items.find((i) => i.id === p.id);
    if (!it || it.kind !== 'surface' || it.hidden) return null;
    const list = p.list.filter(([i, j]) => i < it.surface.cvs.length && j < it.surface.cvs[0].length);
    return list.length ? { id: p.id, list } : null;
  }
  /** A click on a control point: it becomes the pick; with `add` (Shift) it joins the pick, or leaves it when already in. */
  pickPole(id, i, j, add = false) {
    const now = this.poles, list = add && now && now.id === id ? now.list.map((q) => q.slice()) : [];
    const at = list.findIndex((q) => q[0] === i && q[1] === j);
    if (at >= 0) list.splice(at, 1); else list.push([i, j]);
    this._poles = list.length ? { id, list } : null;
    this.onChange('poles');
  }
  clearPoles() { if (this._poles) { this._poles = null; this.onChange('poles'); } }
  /** The patch set as the move would leave it (nothing kept): { doc, report } | { error: { key, vars } }. */
  tryMovePoles(dir, distance) {
    const p = this.poles;
    try {
      const r = this.N.tools.run(this.doc, 'surface.movePoles', { surface: p && p.id, poles: p ? p.list : [], dir, distance });
      return { doc: r.doc, report: r.report.poles };
    } catch (e) { return { error: { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || { error: String(e?.message || e) } } }; }
  }
  /** Move the picked points: one history step. → { ok, report } | { ok: false, error } */
  movePoles(dir, distance, label) {
    const r = this.tryMovePoles(dir, distance);
    if (r.error) return { ok: false, error: r.error };
    if (r.report.distance) this.push(r.doc, label);
    return { ok: true, report: r.report };
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  /** A file opened (or a new one): its patch set, history cleared. */
  load(doc) { this.doc = doc ? this.N.doc.cleanDoc(doc) : this.N.doc.newDoc(); this.past = []; this.future = []; this.cancel(); this.onChange('load'); }
  clear() { this.load(null); }
  start(cmdId) {
    if (!this.N.tools.COMMANDS[cmdId]) return false;
    this.cmd = cmdId; this.picks = []; this.points = null; this.onSurf = null; this.opts = { ...this.N.tools.COMMANDS[cmdId].options };
    if ('width' in this.opts && 'law' in this.opts) {   // MW.413: the Size choice sits right under the radius
      const { radius, ...rest } = this.opts;
      this.opts = { radius, size: 'radius', ...rest, points: [] };
    }
    if (cmdId === 'solid.fillet_edges') this.opts.chain = null;   // MW.1137: One setting along the chain: null = on when the picked edges form a tangent run
    if (cmdId === 'surface.network') this.opts.profiles = 2;
    this.onChange('cmd');
    return true;
  }
  /** MW.424: open a curve made from formulas again: the boxes hold its formulas and Run rebuilds that curve in place. */
  editFormula(id) {
    const it = this.doc.items.find((i) => i.id === id);
    if (!it || it.kind !== 'curve' || !it.formula || !this.start('curve.formula')) return false;
    Object.assign(this.opts, it.formula, { curve: id });
    this.onChange('pick'); return true;
  }
  cancel() { if (this.cmd) { this.cmd = null; this.picks = []; this.points = null; this.onSurf = null; this.opts = {}; this.onChange('cmd'); } }
  // ---- MW.755: Curve on surface. The host clicks places on a surface: target = { surface: id } or { face: { surface, trim?, name } } (a part face
  // taken as a surface), uv = the places, pts = the same in space.
  setOnSurface(target, uv, pts) {
    if (this.cmd !== 'curve.onSurface') return;
    this.onSurf = uv.length ? { ...target, uv: uv.map((q) => q.slice()) } : null;
    this.points = pts.map((p) => p.slice());
    this.onChange('pick');
  }
  /** A point of a finished curve dragged to a new place: rebuild that curve where it is, one history step. → { ok, report } | { ok: false, error } */
  moveOnPoint(id, index, uv, label = 'curve.onSurface') {
    const it = this.N.doc.item(this.doc, id), on = it && it.on;
    if (!on || !on.uv || !on.uv[index]) return { ok: false, error: { key: 'nurbs.ui.err.option' } };
    const next = on.uv.map((q, i) => (i === index ? uv.slice() : q.slice()));
    let r;
    try { r = this.N.tools.run(this.doc, 'curve.onSurface', { ...on, uv: next, curve: id }); } catch (e) {
      return { ok: false, error: { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || { error: String(e?.message || e) } } };
    }
    this.push(r.doc, label);
    return { ok: true, report: r.report };
  }
  need() {
    if (!this.cmd) return null;
    const miss = needsOf(this.N, this.cmd, this.picks, this.points, this.opts);
    if (miss && this.cmd === 'curve.join') {   // MW.739: the host's edges and sketch curves count too
      const have = this.picks.length + this.external();
      return have >= miss.n ? null : { ...miss, have };
    }
    return miss;
  }
  /** Add a pick; a surface command that wants an edge needs ref.sub = u0|u1|v0|v1, a curve end command start|end. */
  pick(ref) {
    if (!this.cmd || !ref || typeof ref.id !== 'string') return false;
    const sl = slots(this.N, this.cmd, this.opts);
    const net = this.cmd === 'surface.network', more = this.extra();
    const proj = this.cmd === 'curve.project' || this.cmd === 'curve.pull';   // MW.409: after the first curve and surface, more of either kind
    const itx = proj ? this.N.doc.item(this.doc, ref.id) : null;
    const s = sl[this.picks.length] || (proj && itx && (itx.kind === 'curve' || itx.kind === 'surface') ? { kind: itx.kind, sub: null } : null) || (net ? { kind: 'curve', sub: null } : more ? { kind: more, sub: null } : null);   // a network takes more than four curves
    if (!s) return false;
    if (s.kind === 'solid') {   // by the solid's own id, or by one of its faces (a click in the view)
      const SO = this.N.solid, b = SO.solid(this.doc, ref.id) || SO.solidOf(this.doc, ref.id);
      if (!b || this.picks.some((p) => p.id === b.id)) return false;
      this.picks.push({ id: b.id });
      this.onChange('pick');
      return true;
    }
    const it = this.N.doc.item(this.doc, ref.id);
    if (!it || it.kind !== s.kind) return false;
    if (s.sub === 'edge' && !EDGE.test(ref.sub || '')) return false;
    if (s.sub === 'end' && !END.test(ref.sub || '')) return false;
    if (this.cmd === 'solid.fillet_edges') { if (this.picks.length % 2 === 1 && this.picks.at(-1).id === ref.id) return false; }   // pairs of faces, one pair per edge: a face may be in several pairs, never twice in one
    else if (!s.sub && this.picks.some((p) => p.id === ref.id)) return false;   // the same curve twice is never meant
    this.picks.push(s.sub ? { id: ref.id, sub: ref.sub } : proj ? { id: ref.id, kind: it.kind } : { id: ref.id });
    if (this.cmd === 'curve.offsetSurface' && this.picks.length === 1 && it.on && this.N.doc.item(this.doc, it.on.surface)) this.picks.push({ id: it.on.surface });   // MW.755: the curve knows its surface
    this.onChange('pick');
    return true;
  }
  unpick() { if (this.picks.length) { this.picks.pop(); this.onChange('pick'); } }
  setPoints(pts) {
    this.points = Array.isArray(pts) ? pts.filter((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)).map((p) => p.slice()) : null;
    this.onChange('pick');
  }
  fields() {
    if (!this.cmd) return [];
    // MW.259: Rebuild curve shows the field its method uses
    const unused = this.cmd === 'curve.rebuild' ? (this.opts.method === 'tolerance' ? 'count' : 'tol') : null;
    const hideRs = (name) => this.cmd === 'surface.rebuild' && this.opts.method === 'tolerance' && (name === 'nu' || name === 'nv' || name === 'by');   // MW.1035: Fewest within tolerance has no size to give
    // MW.408: Loft shows a direction only for Along a direction, a strength only when the end is not Free
    const hide = (name) => this.cmd === 'surface.loft' && /^(start|end)(Dir|Strength)$/.test(name)
      && (name.endsWith('Dir') ? this.opts[name.slice(0, -3) + 'Kind'] !== 'direction' : (this.opts[name.slice(0, -8) + 'Kind'] || 'free') === 'free');
    const fil = 'size' in this.opts;   // MW.413: the Size choice decides which boxes show; the point list has its own rows
    const hideSize = (name) => (name === 'chain' || name === 'joints') || fil && (name === 'points' || (name === 'law' && this.opts.size !== 'points') || (name === 'width' && this.opts.size !== 'width') || ((name === 'radius2' || name === 'radius') && this.opts.size === 'width') || (name === 'perEdge'));
    const hideRho = (name) => name === 'rho' && 'section' in this.opts && this.opts.section !== 'conic';   // MW.410: the rho box belongs to Conic
    const hideDir = (name) => (this.cmd === 'curve.project' && name === 'dir' && this.opts.along !== 'typed') || (this.cmd === 'curve.join' && name === 'smoothTol' && !this.opts.smooth)   // MW.409, MW.739
      || (this.cmd === 'curve.onSurface' && (name === 'curve' || (this.opts.closed && /^(start|end)(To|Match)$/.test(name)) || (/^(start|end)Match$/.test(name) && !this.opts[name.slice(0, -5) + 'To'])));   // MW.755
    if (this.cmd === 'curve.formula') return Object.entries(this.opts).filter(([name]) => name !== 'curve' && name !== 'name').map(([name, value]) => ({ name, kind: FORMULA_TEXT.includes(name) ? 'text' : 'number', value }));   // MW.424
    const hideSym = (name) => this.cmd === 'solid.thicken' && this.opts.symmetric && (name === 'second' || name === 'flip');   // MW.771: Symmetric uses neither
    return Object.entries(this.opts).filter(([name]) => name !== unused && !hideRs(name) && !hideSym(name) && !hide(name) && !hideDir(name) && !hideRho(name) && !hideSize(name)).map(([name, value]) => ({ name, kind: name === 'profiles' ? 'int' : fieldKind(name, this.N.tools.COMMANDS[this.cmd].options[name] ?? value), value }));
  }
  /** MW.413: the radius points of a fillet, as rows { t (0–1 along the edge), radius }; the list is kept in order. */
  addPoint() {
    if (!this.cmd || !('size' in this.opts)) return { key: 'nurbs.ui.err.option' };
    const ts = [0, ...this.opts.points.map((q) => q.t), 1].sort((a, b) => a - b);
    if (this.opts.points.length >= 30) return { key: 'nurbs.ui.err.point_many' };
    let best = 0, at = 0.5;
    for (let i = 0; i < ts.length - 1; i++) if (ts[i + 1] - ts[i] > best) { best = ts[i + 1] - ts[i]; at = (ts[i] + ts[i + 1]) / 2; }
    this.opts.points = [...this.opts.points, { t: Math.round(at * 1e6) / 1e6, radius: this.opts.radius }].sort((a, b) => a.t - b.t);
    this.onChange('pick'); return null;
  }
  removePoint(i) { if (this.cmd && this.opts.points && this.opts.points[i]) { this.opts.points = this.opts.points.filter((_, k) => k !== i); this.onChange('pick'); } }
  // ---- MW.1137: a run of edges that flow into each other: one setting along it, a radius at each joint
  /** The picked edges as { a, b } face pairs of one solid (null when there are fewer than two or the faces are not of one solid). */
  _edgePairs() {
    if (this.cmd !== 'solid.fillet_edges' || this.picks.length < 4 || this.picks.length % 2) return null;
    const sa = this.N.solid.solidOf(this.doc, this.picks[0].id);
    if (!sa) return null;
    const out = [];
    for (let i = 0; i < this.picks.length; i += 2) out.push({ a: this.picks[i].id, b: this.picks[i + 1].id });
    return { solid: sa.id, edges: out };
  }
  /** { run, closed, length, edges, tangent, joints: [{ at, t, angle }] } for the picked edges ({ run: false } when they are not one run). */
  runState() {
    const e = this._edgePairs();
    if (!e) return { run: false };
    const key = e.edges.map((x) => x.a + '/' + x.b).join('|');
    if (this._run && this._run.doc === this.doc && this._run.key === key) return this._run.state;
    const state = this.N.blend.chainCheck(this.doc, e.solid, e.edges);
    this._run = { doc: this.doc, key, state };
    return state;
  }
  /** The tick One setting along the chain as the person sees it: what they set, else on when the edges are a tangent run. */
  chainTick() {
    const st = this.runState();
    if (!st.run) return false;
    return this.opts.chain === true || this.opts.chain === false ? this.opts.chain : !!st.tangent;
  }
  setChain(on) { if (this.cmd === 'solid.fillet_edges') { this.opts.chain = !!on; this.opts.points = (this.opts.points || []).filter((q) => !Number.isInteger(q.joint)); this.onChange('pick'); } }
  /** A radius at each joint: one row for each joint of the run (a run that closes: from its start; an open run: its inner joints), at the radius above. */
  jointRows() {
    const st = this.runState();
    if (!this.chainTick() || !st.run) return { key: 'nurbs.ui.err.chain_none' };
    const rows = st.joints.filter((j) => st.closed || (j.at > 0 && j.at < st.edges)).map((j) => ({ t: Math.round(j.t * 1e6) / 1e6, radius: this.opts.radius, joint: j.at }));
    if (!rows.length) return { key: 'nurbs.ui.err.chain_none' };
    this.opts.size = 'points';
    this.opts.points = [...(this.opts.points || []).filter((q) => !Number.isInteger(q.joint) && !rows.some((r) => r.t === q.t)), ...rows].sort((a, b) => a.t - b.t);
    this.onChange('pick'); return null;
  }
  /** field 'percent' (0–100 along the edge) or 'radius' of row i, from the text typed. */
  setPoint(i, field, text) {
    const q = this.opts.points && this.opts.points[i];
    if (!q) return { key: 'nurbs.ui.err.option' };
    const v = Number(String(text ?? '').trim().replace(',', '.'));
    if (!Number.isFinite(v)) return { key: 'nurbs.ui.err.number' };
    const next = { ...q };
    if (field === 'percent') { if (v < 0 || v > 100) return { key: 'nurbs.ui.err.range', vars: { min: 0, max: 100 } }; next.t = v / 100; delete next.joint; }
    else { if (v < 0 || v > 1e6) return { key: 'nurbs.ui.err.range', vars: { min: 0, max: 1e6 } }; next.radius = v; }
    if (next.radius === 0 && next.t !== 0 && next.t !== 1) return { key: 'nurbs.ui.err.point_zero' };
    if (this.opts.points.some((o, k) => k !== i && o.t === next.t)) return { key: 'nurbs.ui.err.point_twice' };
    this.opts.points = this.opts.points.map((o, k) => (k === i ? next : o)).sort((a, b) => a.t - b.t);
    this.onChange('pick'); return null;
  }
  /** MW.413: where the radius points lie on the picked edge(s), for the view to draw ([[x, y, z] mm]; empty when there is nothing to show). */
  marks() {
    if (!this.cmd || !('size' in this.opts) || this.opts.size !== 'points' || this.picks.length < 2) return [];
    const ts = this.opts.points.map((q) => q.t), out = [];
    const run = this.chainTick() ? this._edgePairs() : null;
    const key = this.picks.map((p) => p.id).join('|') + '#' + ts.join(',') + (run ? '#run' : '');
    if (this._marks && this._marks.doc === this.doc && this._marks.key === key) return this._marks.list;
    if (run) {   // MW.1137: the places are fractions of the whole run
      const m = this.N.blend.chainMarks(this.doc, run.solid, run.edges, ts) || [];
      this._marks = { doc: this.doc, key, list: m };
      return m;
    }
    for (let i = 0; i + 1 < this.picks.length; i += 2) {
      const sa = this.N.solid.solidOf(this.doc, this.picks[i].id);
      if (!sa) continue;
      const m = this.N.blend.edgeMarks(this.doc, sa.id, this.picks[i].id, this.picks[i + 1].id, ts);
      if (m) out.push(...m);
    }
    this._marks = { doc: this.doc, key, list: out };
    return out;
  }
  /** MW.545: exchange the reach on the first face (radius) and the second distance. The picked faces keep their order, so only the two numbers move. */
  swapSides() {
    if (!this.cmd || !('distance2' in this.opts) || !(this.opts.distance2 > 0)) return { key: 'nurbs.ui.err.swap_none' };
    const r = this.opts.radius;
    this.opts.radius = this.opts.distance2; this.opts.distance2 = r;
    this.onChange('pick'); return null;
  }
  /** MW.545: the box that has focus (null for none); the view then tints the face its number belongs to. Draw only: the panel keeps its field. */
  setFocus(name) {
    const f = name === 'radius' || name === 'distance2' || /^continuity[1-4]$/.test(name || '') ? name : null;
    if (f === this.focusField) return;
    this.focusField = f; this.onChange('focus');
  }
  /** MW.545: [{ id, text }]: the face each focused number belongs to (the first face of every picked pair has the radius, the second the second distance). */
  sides() {
    const f = this.focusField;
    if (f && /^continuity[1-4]$/.test(f)) {   // MW.348: Patch: the picked curve whose edge the focused box sets is drawn bold
      const pk = this.picks[Number(f.slice(-1)) - 1];
      return this.cmd === 'surface.coons' && pk ? [{ id: pk.id, text: this.opts[f], curve: true }] : [];
    }
    if (!f || !this.cmd || !('distance2' in this.opts) || this.picks.length < 2) return [];
    const out = [], v = f === 'radius' ? this.opts.radius : this.opts.distance2;
    for (let i = 0; i + 1 < this.picks.length; i += 2) out.push({ id: this.picks[f === 'radius' ? i : i + 1].id, text: String(Math.round(v * 1e6) / 1e6) });
    return out;
  }
  /** One option from the text in its field (numbers in mm, angles in degrees, a share 0–1 for `at`). */
  continuityChoices(name) { return continuityChoices(this.cmd, name); }
  setOption(name, text) {
    if (!this.cmd || !(name in this.opts)) return { key: 'nurbs.ui.err.option' };
    const kind = name === 'profiles' ? 'int' : fieldKind(name, this.N.tools.COMMANDS[this.cmd].options[name] ?? this.opts[name]);
    const s = String(text ?? '').trim();
    const num = (x) => { const v = Number(String(x).trim().replace(',', '.')); return Number.isFinite(v) ? v : NaN; };
    let v;
    if (this.cmd === 'curve.formula' && FORMULA_TEXT.includes(name)) { if (s.length > 2000) return { key: 'nurbs.ui.err.option' }; this.opts[name] = s; return null; }   // MW.424: the library reads and words the text
    if (kind === 'continuity') { if (!continuityChoices(this.cmd, name).includes(s)) return { key: 'nurbs.ui.err.continuity' }; v = s; }
    else if (kind === 'along') { if (!ALONG.includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; this.opts.along = s; this.onChange('pick'); return null; }   // MW.409: the typed vector shows only for Typed
    else if (kind === 'frame') { if (!['rmf', 'fixed'].includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }
    else if (kind === 'dir') { if (!(this.cmd === 'surface.isocurve' ? ['u', 'v', 'both'] : ['u', 'v']).includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }
    else if (kind === 'endkind') {   // MW.408
      if (!LOFT_KINDS.includes(s)) return { key: 'nurbs.ui.err.option' };
      v = s;
      this.picks = this.picks.slice(0, 2);   // the edges asked for belong to the old choice
    }
    else if (kind === 'section') {   // MW.410
      if (!['circular', 'conic', 'curvature'].includes(s)) return { key: 'nurbs.ui.err.option' };
      if (s === 'circular' && this.opts.distance2 > 0) return { key: 'nurbs.ui.err.section_two' };
      v = s;
    }
    else if (kind === 'size') {   // MW.413
      if (!['radius', 'points', 'width'].includes(s)) return { key: 'nurbs.ui.err.option' };
      if (s === 'points' && !(this.opts.points || []).length) this.opts.points = [{ t: 0.5, radius: Math.round(this.opts.radius * 2 * 1e4) / 1e4 }];
      if (s === 'width' && !(this.opts.width > 0)) this.opts.width = Math.round(this.opts.radius * 1.5 * 1e4) / 1e4;
      this.opts.size = s; this.onChange('pick'); return null;
    }
    else if (kind === 'law') { if (!['smooth', 'linear'].includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }
    else if (kind === 'sizeby') { if (!['points', 'spans'].includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }   // MW.1035
    else if (kind === 'method') { if (!['count', 'tolerance'].includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }   // MW.259
    else if (kind === 'match') { if (!['param', 'length'].includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }   // DC.131
    else if (kind === 'endpick') { if (s && !/^[A-Za-z0-9_.-]{1,64}\.(start|end)$/.test(s)) return { key: 'nurbs.ui.err.option' }; v = s; }   // MW.755
    else if (kind === 'endmatch') { if (!['G0', 'G1', 'G2'].includes(s)) return { key: 'nurbs.ui.err.option' }; v = s; }
    else if (kind === 'bool') v = s === 'true' || s === '1' || s === 'on';
    else if (kind === 'vec3' || kind === 'pair') {
      const parts = s.split(/[\s,;]+/).filter(Boolean).map(num);   // "0, 0, 10" or "0 0 10" (a decimal point, never a comma, inside a vector)
      const n = kind === 'vec3' ? 3 : 2;
      if (parts.length !== n || parts.some(Number.isNaN)) return { key: kind === 'vec3' ? 'nurbs.ui.err.vec3' : 'nurbs.ui.err.pair' };
      v = parts;
    } else {
      v = num(s);
      if (Number.isNaN(v)) return { key: 'nurbs.ui.err.number' };
      if (kind === 'int' && !Number.isInteger(v)) return { key: 'nurbs.ui.err.whole' };
      const lim = name === 'profiles' ? [2, 1000] : this.cmd === 'surface.rebuild' && name === 'tol' ? [0, 1000] : this.cmd === 'surface.rebuild' && (name === 'nu' || name === 'nv') ? [1, 1000] : this.cmd === 'surface.isocurve' && name === 'count' ? [1, 64] : this.cmd === 'curve.path' && name === 'radius' ? [0, 1e6] : LIMITS[name];
      if (lim && (v < lim[0] || v > lim[1])) return { key: 'nurbs.ui.err.range', vars: { min: lim[0], max: lim[1] } };
      if (name === 'distance' && v === 0) return { key: 'nurbs.ui.err.zero' };
    }
    this.opts[name] = v;
    if (name === 'distance2' && v > 0 && this.opts.section === 'circular') this.opts.section = 'conic';   // two distances have no circular round
    if (kind === 'section' || name === 'distance2' || kind === 'method' || kind === 'sizeby' || kind === 'endkind' || /^(start|end)Strength$/.test(name) || name === 'smooth' || name === 'symmetric' || (this.cmd === 'curve.onSurface' && name !== 'tol')) this.onChange('pick');   // other fields show
    return null;
  }
  push(doc, label) {
    this.past.push({ doc: this.doc, label });
    if (this.past.length > MAX_HISTORY) this.past.shift();
    this.future = [];
    this.doc = doc;
    this.onChange('doc', label);
  }
  /** Run the collected command: one history step. Errors from cc-nurbs come back as { key, vars }, nothing changes. */
  run(label = '') {
    if (!this.cmd) return { ok: false, error: { key: 'nurbs.ui.err.no_command' } };
    const miss = this.need();
    if (miss) return { ok: false, error: { key: 'nurbs.ui.need.' + miss.kind, vars: { n: miss.n, have: miss.have } } };
    const args = argsFor(this.cmd, this.picks, this.opts);
    if (this.points) args.points = this.points;
    if (this.cmd === 'solid.fillet_edges') {   // MW.1137: the run: its joints' rows become joints, the tick says whether the edges are one run
      const on = this.chainTick();
      args.chain = on;
      const pts = Array.isArray(args.points) ? args.points : [];
      if (on) {
        const js = pts.filter((q) => Number.isInteger(q.joint));
        if (js.length) args.joints = js.map((q) => ({ at: q.joint, radius: q.radius }));
        if (pts.length) args.points = pts.filter((q) => !Number.isInteger(q.joint)).map((q) => ({ t: q.t, radius: q.radius }));
        if (args.points && !args.points.length) delete args.points;
      } else if (pts.length) args.points = pts.map((q) => ({ t: q.t, radius: q.radius }));
    }
    if (this.cmd === 'curve.onSurface') { if (!this.onSurf) return { ok: false, error: { key: 'nurbs.ui.need.on_surface', vars: {} } }; Object.assign(args, this.onSurf); if (args.closed) { args.startTo = ''; args.endTo = ''; } }   // MW.755
    let r;
    try { r = this.N.tools.run(this.doc, this.cmd, args, this.env); } catch (e) {
      if (e && typeof e.code === 'string') return { ok: false, error: { key: e.code, vars: e.vars || {} } };
      return { ok: false, error: { key: 'nurbs.ui.err.failed', vars: { error: String(e && e.message || e) } } };
    }
    const cmd = this.cmd;
    this.push(r.doc, label || cmd);
    this.cmd = null; this.picks = []; this.points = null; this.onSurf = null; this.opts = {};
    this.onChange('cmd');
    return { ok: true, cmd, ids: r.ids, report: r.report, problems: r.problems };
  }
  /** A fix from Problems ("Match"): surface.match with the problem's own arguments. */
  match({ a, edgeA, b, edgeB, want }, label = 'surface.match') {
    let r;
    try { r = this.N.tools.run(this.doc, 'surface.match', { surface: a, edge: edgeA, target: b, targetEdge: edgeB, continuity: want }); } catch (e) {
      return { ok: false, error: { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || {} } };
    }
    this.push(r.doc, label);
    return { ok: true, report: r.report };
  }
  remove(id, label = 'remove') { if (!this.N.doc.item(this.doc, id)) return false; this.push(this.N.doc.remove(this.doc, id), label); return true; }
  rename(id, name, label = 'rename') {
    if (!this.N.doc.item(this.doc, id)) return false;
    const clean = this.N.doc.cleanDoc({ ...this.doc, items: this.doc.items.map((i) => (i.id === id ? { ...i, name: String(name ?? '') } : i)) });
    this.push(clean, label); return true;
  }
  setHidden(id, on, label = 'hide') {
    if (!this.N.doc.item(this.doc, id)) return false;
    this.push({ ...this.doc, items: this.doc.items.map((i) => { if (i.id !== id) return i; const c = { ...i }; if (on) c.hidden = true; else delete c.hidden; return c; }) }, label);
    return true;
  }
  /** Add another patch set's curves and surfaces (an imported STEP or IGES), each with a fresh id; its links come along. */
  importDoc(other, label = 'import') {
    const src = this.N.doc.cleanDoc(other);
    let d = this.doc;
    const ids = new Map();
    for (const it of src.items) {
      const r = this.N.doc.add(d, it.kind, it[it.kind], { name: it.name }); d = r.doc; ids.set(it.id, r.id);
      if (it.trim) d = this.N.doc.setTrim(d, r.id, it.trim);   // a trimmed face stays trimmed
    }
    for (const l of src.links) if (ids.has(l.a) && ids.has(l.b)) d = this.N.doc.link(d, ids.get(l.a), l.edgeA, ids.get(l.b), l.edgeB, l.want);
    const sols = this.N.solid.solids(src).map((b) => ({ name: b.name, faces: b.faces.map((f) => ids.get(f)).filter(Boolean), brep: b.brep || null })).filter((b) => b.faces.length);   // MW.1210: the exact topology rides along (checked again by cleanDoc), so an opened IGES or STEP solid still writes its true surfaces
    if (sols.length) {   // the solids come along as groups of the new faces (checked again by cleanDoc)
      let n = this.N.solid.solids(d).length;
      const used = new Set([...d.items.map((i) => i.id), ...this.N.solid.solids(d).map((b) => b.id)]);
      const add = sols.map((b) => { do n++; while (used.has('b' + n)); used.add('b' + n); return { id: 'b' + n, name: b.name, faces: b.faces, ...(b.brep ? { brep: b.brep } : {}) }; });
      d = this.N.doc.cleanDoc({ ...d, solids: [...this.N.solid.solids(d), ...add] });
    }
    if (!src.items.length) return { ok: false, error: { key: 'nurbs.ui.err.import_empty' } };
    this.push(d, label);
    return { ok: true, n: src.items.length, ids: [...ids.values()] };
  }
  removeSolid(id, { faces = false } = {}, label = 'remove') {
    if (!this.N.solid.solid(this.doc, id)) return false;
    this.push(this.N.solid.removeSolid(this.doc, id, { faces }), label); return true;
  }
  undo() { const s = this.past.pop(); if (!s) return null; this.future.push({ doc: this.doc, label: s.label }); this.doc = s.doc; this.cancel(); this.onChange('doc', s.label); return s.label; }
  redo() { const s = this.future.pop(); if (!s) return null; this.past.push({ doc: this.doc, label: s.label }); this.doc = s.doc; this.cancel(); this.onChange('doc', s.label); return s.label; }
}
