/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-step is a standalone library; its refusals are codes (the app words them). */
/**
 * csg.js — cc-step: the solids a STEP file gives as a tree of primitives and Boolean operations (ISO 10303-42 geometric_model_schema:
 * csg_solid, boolean_result, boolean_operator, csg_primitive: block, right_circular_cylinder, right_circular_cone, sphere, torus).
 * Written from the published long-form schemas (refs/step-spec/AP214E3_2010.exp) and nothing else. DOM-free; untrusted input
 * (depth, node count and every reference checked, a loop refused).
 *
 * What the schema text gives, attribute by attribute (in file order, after the name every representation item starts with):
 *   csg_solid               tree_root_expression : csg_select (a boolean_result or a csg_primitive)
 *   boolean_result          operator : boolean_operator (union | intersection | difference), first_operand, second_operand
 *                           (boolean_operand = solid_model | half_space_solid | csg_primitive | boolean_result); difference = first minus second
 *   block                   position : axis2_placement_3d, x, y, z   (the block's corner is at the placement's origin; x, y, z run along its axes)
 *   right_circular_cylinder position : axis1_placement, height, radius   (the placement's origin is the centre of the base, the axis points to the other end)
 *   right_circular_cone     position : axis1_placement, height, radius, semi_angle   (origin: centre of the base of radius `radius`; at `height`
 *                           along the axis the radius is radius - height * tan(semi_angle); a point there is a cone to its apex)
 *   sphere                  radius, centre : point
 *   torus                   position : axis1_placement, major_radius, minor_radius   (origin: the centre; the axis is the ring's axis)
 *
 *   readTrees(R, ix, { unitMm, angle }) → [{ name, unitMm, root, refused? }]
 *     root = { op: 'union' | 'difference' | 'intersection', a, b }
 *          | { shape: 'block' | 'cylinder' | 'cone' | 'sphere' | 'torus', sizes, place (4 x 4, row major, mm, columns = x y z axes and the origin), name }
 *          | { unread: '<entity name>' }
 *     sizes: block { x, y, z }, cylinder { radius, height }, cone { radius, radius2 (at the top), height }, sphere { radius }, torus { major, minor } (mm)
 *     refused: a code (step.err.csg_deep, step.err.csg_big, step.err.csg_loop, step.err.csg_bad, step.err.csg_cone) when the tree cannot be read; root is then null.
 */
import * as G from './geom.js';

export const MAX_DEPTH = 200;
export const MAX_NODES = 5000;
const { sub, mul, dot, cross, len, norm } = G.V3;

class Refuse extends Error { constructor(code, vars = {}) { super(code); this.code = code; this.vars = vars; } }

const OPS = { UNION: 'union', INTERSECTION: 'intersection', DIFFERENCE: 'difference' };
const PRIMS = new Set(['BLOCK', 'RIGHT_CIRCULAR_CYLINDER', 'RIGHT_CIRCULAR_CONE', 'SPHERE', 'TORUS']);

export function readTrees(R, ix, { unitMm = 1, angle = 1 } = {}) {
  const { get, ref, part, num } = R;
  const roots = [], used = new Set();
  for (let i = 0; i < ix.count; i++) if (ix.names[ix.types[i]] === 'CSG_SOLID') roots.push(ix.ids[i]);
  if (!roots.length) return [];
  const name = (e) => { const s = e && e.params && e.params[0]; return typeof s === 'string' && s.trim() ? s.trim().slice(0, 120) : null; };
  const nodes = { n: 0 };
  const point = (id) => {
    const e = get(id);
    if (!e || e.type !== 'CARTESIAN_POINT') return null;
    const c = e.params[1];
    if (!Array.isArray(c) || c.length < 2 || !c.every((x) => Number.isFinite(x))) return null;
    return [c[0] * unitMm, c[1] * unitMm, (c[2] || 0) * unitMm];
  };
  const dir = (id) => {
    const e = get(id);
    if (!e || e.type !== 'DIRECTION') return null;
    const c = e.params[1];
    if (!Array.isArray(c) || c.length < 2 || !c.every((x) => Number.isFinite(x))) return null;
    const d = [c[0], c[1], c[2] || 0];
    return len(d) > 0 ? norm(d) : null;
  };
  /** The frame of an axis2_placement_3d (3D) or an axis1_placement (z = its axis; x any square direction). */
  const frameOf = (id, one) => {
    const e = get(id);
    if (!e) return null;
    if (one ? e.type !== 'AXIS1_PLACEMENT' : e.type !== 'AXIS2_PLACEMENT_3D') return null;
    const o = point(ref(e.params[1]));
    if (!o) return null;
    const a = e.params[2] ? dir(ref(e.params[2])) : null;
    if (e.params[2] && !a) return null;
    if (one) return G.frame(o, a, null);
    const r = e.params[3] ? dir(ref(e.params[3])) : null;
    if (e.params[3] && !r) return null;
    return G.frame(o, a, r);
  };
  const matrix = (F) => [[F.x[0], F.y[0], F.z[0], F.o[0]], [F.x[1], F.y[1], F.z[1], F.o[1]], [F.x[2], F.y[2], F.z[2], F.o[2]], [0, 0, 0, 1]];
  const pos = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  const len1 = (x) => { const v = num(x); return Number.isFinite(v) ? v * unitMm : NaN; };

  const primitive = (e) => {
    const p = e.params, nm = name(e);
    switch (e.type) {
      case 'BLOCK': {
        const F = frameOf(ref(p[1]), false), x = pos(len1(p[2])), y = pos(len1(p[3])), z = pos(len1(p[4]));
        if (!F || !x || !y || !z) throw new Refuse('step.err.csg_bad', { type: e.type });
        return { shape: 'block', sizes: { x, y, z }, place: matrix(F), name: nm };
      }
      case 'RIGHT_CIRCULAR_CYLINDER': {
        const F = frameOf(ref(p[1]), true), height = pos(len1(p[2])), radius = pos(len1(p[3]));
        if (!F || !height || !radius) throw new Refuse('step.err.csg_bad', { type: e.type });
        return { shape: 'cylinder', sizes: { radius, height }, place: matrix(F), name: nm };
      }
      case 'RIGHT_CIRCULAR_CONE': {
        const F = frameOf(ref(p[1]), true), height = pos(len1(p[2])), radius = len1(p[3]), a = num(p[4]) * angle;
        if (!F || !height || !Number.isFinite(radius) || radius < 0 || !Number.isFinite(a)) throw new Refuse('step.err.csg_bad', { type: e.type });
        if (Math.abs(a) >= Math.PI / 2 - 1e-9) throw new Refuse('step.err.csg_cone', { why: 'angle' });
        const radius2 = radius - height * Math.tan(a);
        if (radius2 < -1e-12 * Math.max(1, radius)) throw new Refuse('step.err.csg_cone', { why: 'past_apex' });
        const r2 = Math.max(0, radius2);
        if (!(radius > 0 || r2 > 0)) throw new Refuse('step.err.csg_cone', { why: 'flat' });
        return { shape: 'cone', sizes: { radius, radius2: r2, height }, place: matrix(F), name: nm };
      }
      case 'SPHERE': {
        const radius = pos(len1(p[1])), c = point(ref(p[2]));
        if (!radius || !c) throw new Refuse('step.err.csg_bad', { type: e.type });
        return { shape: 'sphere', sizes: { radius }, place: matrix({ o: c, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }), name: nm };
      }
      default: {   // TORUS
        const F = frameOf(ref(p[1]), true), major = pos(len1(p[2])), minor = pos(len1(p[3]));
        if (!F || !major || !minor || !(major > minor)) throw new Refuse('step.err.csg_bad', { type: e.type });
        return { shape: 'torus', sizes: { major, minor }, place: matrix(F), name: nm };
      }
    }
  };

  /** One operand (an instance id) as a node; `path` holds the ids on the way down (a loop is refused), `depth` counts. */
  const node = (id, path, depth) => {
    if (depth > MAX_DEPTH) throw new Refuse('step.err.csg_deep', { max: MAX_DEPTH });
    if (++nodes.n > MAX_NODES) throw new Refuse('step.err.csg_big', { max: MAX_NODES });
    if (typeof id !== 'number') throw new Refuse('step.err.csg_bad', { type: '?' });
    if (path.has(id)) throw new Refuse('step.err.csg_loop');
    const e = get(id);
    if (!e) throw new Refuse('step.err.csg_bad', { type: '?' });
    const t = e.type || (e.parts && e.parts[0] && e.parts[0].type) || '?';
    if (PRIMS.has(e.type)) return primitive(e);
    if (e.type === 'BOOLEAN_RESULT') {
      const op = e.params[1] && e.params[1].enum ? OPS[e.params[1].enum] : null;
      if (!op) throw new Refuse('step.err.csg_bad', { type: e.type });
      path.add(id);
      const a = node(ref(e.params[2]), path, depth + 1), b = node(ref(e.params[3]), path, depth + 1);
      path.delete(id);
      return { op, a, b };
    }
    if (e.type === 'CSG_SOLID') { used.add(id); path.add(id); const r = node(ref(e.params[1]), path, depth + 1); path.delete(id); return r; }
    return { unread: t };
  };

  const out = [];
  for (const id of roots) {
    const e = get(id);
    if (!e) continue;
    nodes.n = 0;
    const t = { name: name(e), unitMm, root: null, id };
    try { t.root = node(id, new Set(), 0); } catch (err) { if (!(err instanceof Refuse)) throw err; t.refused = err.code; t.vars = err.vars; }
    out.push(t);
  }
  // a csg_solid another one is built on is part of that one, not a tree of its own
  const inner = new Set();
  for (const id of roots) { const e = get(id); const r = e && ref(e.params[1]); if (r !== null && get(r)?.type === 'CSG_SOLID') inner.add(r); }
  const refd = new Set();
  const scan = (id) => { const e = get(id); if (!e) return; for (const x of e.params || []) { const r = ref(x); if (r !== null && get(r)?.type === 'CSG_SOLID') refd.add(r); } };
  for (let i = 0; i < ix.count; i++) { const t = ix.names[ix.types[i]]; if (t === 'BOOLEAN_RESULT') scan(ix.ids[i]); }
  return out.filter((t) => !inner.has(t.id) && !refd.has(t.id)).map(({ id, ...t }) => t);
}
