/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel is a standalone library; its errors are codes (krn.err.*), the host words them. */
/**
 * index.js — cc-kernel (0.12 KRN.1 phase 2, session `krn-phase2`): ONE CONTRACT for every solid engine. A host registers the engines
 * it carries and calls them through this file; an engine wraps what it is handed (a NURBS library, a mesh Boolean module, a
 * WebAssembly kernel) and never the other way round. DOM-free, no imports from outside the folder. Map and the full contract:
 * docs/apps/kernel.md.
 *
 *   CONTRACT = 1 · LEVELS = ['none', 'approximate', 'exact'] (caps) · METHODS = ['approximate', 'surface', 'exact'] (a Result's method) · methodMeets
 *   KernelError (code 'krn.err.*', vars) · fail(code, vars)
 *   createRegistry() → { register(engine), unregister(id), engines(), get(id), pick(need), explain(need), transfer(solid, to, opts) }
 *   register · unregister · engines · get · pick · explain · transfer — the same on one default registry
 *   meets(caps, need) → [missing keys] (empty: the caps meet the need)
 *   result(engine, method, t0, more) → a Result ({ ok, engine, method, ms, … })    handle(engine, n) → a frozen solid handle
 *   SHAPE — the members register() asks of an engine    FIDELITY(format), byFidelity([format]) — the order transfer tries formats in
 *
 * KERNEL NAMES: a host's user chooses a kernel by name ('mesh', 'exact'), and an engine says which one it serves in `kernel` (left
 * out: its id). named(name) is the first engine registered for the name, names() the names there are. An engine may also carry
 * build(part, opts): a host's whole feature history built by it (engine-mesh.js), in the host's own result shape.
 *
 * An engine: { id, contract, loaded, caps, ready(), primitive(kind, args, opts), boolean(a, b, op, opts), tessellate(solid, opts),
 *   measure(solid), faces(solid), edges(solid), toStep(solids, opts), fromStep(text, opts), exportSolid(solid, opts),
 *   importSolid(data, opts), dispose(solid?), feature?(name, solid, args), transform?(solid, matrix, opts), heal?(solid, opts) }.
 *   heal (MW.1187, optional like transform; caps.heal 'exact' | 'approximate' | 'none'): the solid's faces sewn within opts.join, edge loops
 *   closed and turned, faces turned, tiny edges (opts.sliver) removed → Result { solid, report } (report: what was fixed, counted by comparing
 *   before and after); a repair that ends invalid or with less than half the volume is krn.err.failed (cause 'half' | 'invalid' | 'join'),
 *   the input untouched. need.heal in pick(): the engine has it.
 *   transform (0.12 phase 3c, optional like feature; caps.transform 'exact' | 'approximate' | 'none'): the solid moved by a rigid
 *   motion or mirrored; matrix = a 4 × 4 as 16 numbers ROW BY ROW whose 3 × 3 part is orthonormal (determinant −1: a reflection).
 *   need.transform in pick(): the engine has it (need.exact: exactly).
 */
export const CONTRACT = 1;
export const LEVELS = ['none', 'approximate', 'exact'];
/** What a Result's `method` may say. 'surface' (phase 3): every face is exact and every edge lies on both of its faces within a
 *  stated, measured tolerance, but at least one edge is a fitted curve, not a closed form. Better than 'approximate', not 'exact'. */
export const METHODS = ['approximate', 'surface', 'exact'];
/** Does a Result's method meet what a caller requires ('exact' | 'surface' | undefined)? */
export const methodMeets = (method, require) => !require || METHODS.indexOf(method) >= METHODS.indexOf(require);
/** Hand-over formats by fidelity: exact data first, then STEP, then triangles; anything else between STEP and triangles. */
export const FIDELITY = (f) => (/^krn\./.test(f) ? 0 : f === 'step' ? 1 : f === 'mesh' ? 3 : 2);
export const byFidelity = (list) => list.map((f, i) => [f, i]).sort((a, b) => FIDELITY(a[0]) - FIDELITY(b[0]) || a[1] - b[1]).map((x) => x[0]);
export const SHAPE = ['ready', 'primitive', 'boolean', 'tessellate', 'measure', 'faces', 'edges', 'toStep', 'fromStep', 'exportSolid', 'importSolid', 'dispose'];

export class KernelError extends Error { constructor(code, vars = {}) { super(code); this.code = code; this.vars = vars; } }
export const fail = (code, vars) => { throw new KernelError(code, vars); };

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
export const clock = now;
/** A Result: what every call of an engine returns. */
export const result = (engine, method, t0, more = {}) => ({ ok: true, engine, method, ms: Math.round((now() - t0) * 1000) / 1000, ...more });
export const handle = (engine, n) => Object.freeze({ engine, n });

const level = (x) => Math.max(0, LEVELS.indexOf(x || 'none'));
/** Which keys of the need the caps do not meet. */
export function meets(caps, need = {}) {
  const want = need.exact ? 2 : 1, missing = [];
  const ask = (key, have) => { if (level(have) < want) missing.push(key); };
  if (need.loaded && !caps.loaded) missing.push('loaded');
  for (const k of ['boolean', 'measure', 'tessellate', 'faces', 'edges', 'stepWrite', 'stepRead', 'transform', 'heal']) if (need[k]) ask(k, caps[k]);
  // a tessellation is triangles: 'approximate' is all it can be, and all a need for one asks
  if (need.tessellate && level(caps.tessellate) >= 1) { const i = missing.indexOf('tessellate'); if (i >= 0) missing.splice(i, 1); }
  for (const s of need.surfaces || []) ask('surfaces.' + s, (caps.surfaces || {})[s]);
  for (const p of need.primitives || []) ask('primitives.' + p, (caps.primitives || {})[p]);
  for (const f of need.features || []) if (!(caps.features || []).includes(f)) missing.push('features.' + f);
  return missing;
}

export function createRegistry() {
  const list = [];
  const get = (id) => list.find((e) => e.id === id) || null;
  function register(engine) {
    const missing = [];
    if (!engine || typeof engine !== 'object') fail('krn.err.engine_shape', { missing: ['engine'] });
    if (typeof engine.id !== 'string' || !/^[a-z0-9-]{1,32}$/.test(engine.id)) missing.push('id');
    if (engine.contract !== CONTRACT) missing.push('contract');
    if (!engine.caps || typeof engine.caps !== 'object') missing.push('caps');
    for (const m of SHAPE) if (typeof engine[m] !== 'function') missing.push(m);
    if (missing.length) fail('krn.err.engine_shape', { missing });
    if (get(engine.id)) fail('krn.err.engine_taken', { id: engine.id });
    list.push(engine);
    return engine;
  }
  const unregister = (id) => { const i = list.findIndex((e) => e.id === id); if (i >= 0) list.splice(i, 1); return i >= 0; };
  const nameOf = (e) => e.kernel || e.id;
  const names = () => [...new Set(list.map(nameOf))];
  const named = (name) => list.find((e) => nameOf(e) === name) || null;
  const engines = () => list.map((e) => ({ id: e.id, kernel: nameOf(e), contract: e.contract, loaded: !!e.loaded, caps: JSON.parse(JSON.stringify(e.caps)) }));
  const ordered = (need) => { const pref = (need && need.prefer) || []; return [...pref.map(get).filter(Boolean), ...list.filter((e) => !pref.includes(e.id))]; };
  const explain = (need = {}) => ordered(need).map((e) => { const missing = meets({ ...e.caps, loaded: !!e.loaded }, need); return { id: e.id, ok: !missing.length, missing }; });
  const pick = (need = {}) => { const hit = explain(need).find((x) => x.ok); return hit ? get(hit.id) : null; };
  /**
   * A solid handed from its own engine to another. Every format both sides list is tried in order of fidelity — exact data
   * (`krn.*`), then STEP, then triangles (FIDELITY) — until one crosses; the result says which did (`via`) and, for every better
   * one that did not, where it stopped and why (`tried`: [{ format, ok, at: 'export' | 'import', code, why }]; `fallback` is true
   * when `via` is not the first format tried). opts.prefer: [format] = only these, in this order. opts.fallback: false = the first
   * format only (the behaviour before phase 3). opts.require is passed to the receiver, so `require: 'exact'` refuses a format
   * that would arrive approximate and moves on. When nothing crosses, the error is the FIRST format's own (as before), with
   * `vars.tried` added; when the source did not write a format at all the error is krn.err.no_format.
   */
  async function transfer(solid, to, opts = {}) {
    const t0 = now(), from = solid && get(solid.engine), target = typeof to === 'string' ? get(to) : to;
    if (!from) fail('krn.err.no_engine', { id: solid && solid.engine });
    if (!target) fail('krn.err.no_engine', { id: String(to) });
    const give = from.caps.exports || [], take = target.caps.imports || [];
    let order = (opts.prefer || byFidelity(take)).filter((f) => take.includes(f) && give.includes(f));
    if (!order.length) fail('krn.err.no_format', { from: from.id, to: target.id });
    if (opts.fallback === false) order = order.slice(0, 1);
    const tried = [];
    let firstErr = null, measured = null;
    const refused = (format, at, e) => {
      const v = (e && e.vars) || {}, why = v.why || v.cause || (e && e.code) || String(e);
      tried.push({ format, ok: false, at, code: (e && e.code) || 'krn.err.failed', why });
      if (!firstErr) firstErr = e;
    };
    for (const f of order) {
      let data;
      try { data = await from.exportSolid(solid, { as: [f], tol: opts.tol }); } catch (e) { if (!(e instanceof Error) || typeof e.code !== 'string') throw e; refused(f, 'export', e); continue; }
      if (data && data.measured && !measured) measured = data.measured;
      // an engine that cannot write this solid in a format leaves the key out and may say why in `notes`
      if (!data || data[f] == null) { refused(f, 'export', new KernelError('krn.err.no_format', { from: from.id, to: target.id, format: f, why: (data && data.notes && data.notes[f]) || 'not_written' })); continue; }
      let r;
      try { r = await target.importSolid(data, { prefer: [f], tol: opts.tol, require: opts.require }); } catch (e) { if (!(e instanceof Error) || typeof e.code !== 'string') throw e; refused(f, 'import', e); continue; }
      tried.push({ format: f, ok: true });
      const vFrom = measured ? measured.volume : null, vTo = typeof r.volume === 'number' ? r.volume : null;
      return { ...r, via: r.via || f, ms: Math.round((now() - t0) * 1000) / 1000, from: from.id, volumeFrom: vFrom, volumeTo: vTo, relDiff: vFrom && vTo !== null ? Math.abs(vTo - vFrom) / Math.abs(vFrom) : null, tried, fallback: tried.length > 1 };
    }
    if (firstErr && firstErr.vars && typeof firstErr.vars === 'object') { try { firstErr.vars.tried = tried; } catch (_) { /* a frozen error keeps its own vars */ } }
    throw firstErr;
  }
  return { register, unregister, engines, get, named, names, pick, explain, transfer };
}

const main = createRegistry();
export const { register, unregister, engines, get, named, names, pick, explain, transfer } = main;

// ------------------------------------------------------------------------------------------------ what engines share

/** The engine's own check of a handle: its solid, or krn.err.handle. */
export function owned(store, id, solid) {
  const s = solid && solid.engine === id ? store.get(solid.n) : null;
  if (!s) fail('krn.err.handle', { engine: id });
  return s;
}
/** Refuse what the caps do not list. */
export const unsupported = (cap) => fail('krn.err.unsupported', { cap });
export const OPS = ['union', 'subtract', 'intersect'];
export const PRIMITIVES = ['box', 'cylinder', 'cone', 'sphere', 'torus'];
/** Checked primitive arguments (krn.err.args names the one that is wrong). */
export function primitiveArgs(kind, a = {}) {
  const v3 = (x, name, d) => { const p = x === undefined ? d : x; if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) fail('krn.err.args', { arg: name }); return p.slice(); };
  const pos = (x, name, d) => { const n = x === undefined ? d : x; if (!(Number.isFinite(n) && n > 0)) fail('krn.err.args', { arg: name }); return n; };
  if (kind === 'box') { const size = v3(a.size, 'size', [100, 100, 100]); size.forEach((n) => pos(n, 'size')); return { corner: v3(a.corner, 'corner', [0, 0, 0]), size }; }
  if (kind === 'sphere') return { center: v3(a.center, 'center', [0, 0, 0]), radius: pos(a.radius, 'radius', 25) };
  const axis = v3(a.axis, 'axis', [0, 0, 1]);
  if (!(Math.hypot(...axis) > 0)) fail('krn.err.args', { arg: 'axis' });
  if (kind === 'cylinder') return { base: v3(a.base, 'base', [0, 0, 0]), axis, radius: pos(a.radius, 'radius', 20), height: pos(a.height, 'height', 50) };
  if (kind === 'cone') {
    const radius2 = a.radius2 === undefined ? 0 : a.radius2;
    if (!(Number.isFinite(radius2) && radius2 >= 0)) fail('krn.err.args', { arg: 'radius2' });
    const radius = pos(a.radius, 'radius', 20);
    if (radius === radius2) fail('krn.err.args', { arg: 'radius2' });
    return { base: v3(a.base, 'base', [0, 0, 0]), axis, radius, radius2, height: pos(a.height, 'height', 50) };
  }
  if (kind === 'torus') { const major = pos(a.major, 'major', 30), minor = pos(a.minor, 'minor', 10); if (!(major > minor)) fail('krn.err.args', { arg: 'minor' }); return { center: v3(a.center, 'center', [0, 0, 0]), axis, major, minor }; }
  return unsupported('primitives.' + kind);
}
