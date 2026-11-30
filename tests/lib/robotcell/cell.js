/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cell.js — a robot cell for collision work (0.12 EC.19): a robot from a URDF file with its meshes, static obstacles, a tool and the pairs
 * that may touch. Every shape is a triangle mesh with a bounding-volume tree (collide.js); the answer is yes / no with the two pieces involved.
 *
 *   loadCell(urdfText, files?, opts?) → { cell, problems }       files: Map(file name → bytes | text) for the STL meshes the URDF names
 *   new Cell({ robot, shapes, base, obstacles, tool, allowed, toolLink, toolOffset, tcp })
 *        robot        a lib/motion Robot             shapes  Map(link → [{origin: {R, p}, mesh}])  (geom.js readUrdfGeometry, 'collision' shapes
 *                                                    when a link has any, else its 'visual' shapes)
 *        base         the robot root's pose in the cell {R, p}     obstacles  [{name, mesh, T: {R, p}}]   (fixed, in cell coordinates)
 *        tool         {name, mesh, link, T}: a mesh carried by a link at pose T in that link's frame
 *        allowed      [[nameA, nameB], …] pairs that may touch (a robot standing on its pedestal, a tool holding a part); a name is a link
 *                     name, an obstacle name or `tool:<name>`
 *        toolLink     the link whose frame carries the tool point (default: the last link of the tree)   toolOffset  the point in that frame
 *        tcp          {v, a, w, wa}: tool point speed m/s and acceleration m/s², turning rate rad/s and rad/s² for straight moves (defaults 0.25, 1, 1, 4)
 *        jointAccel   rad/s² (m/s² for slides) for joint moves; a URDF has no acceleration limit, so this is a setting (default 2, the value lib/motion uses)
 *   cell.collisions(q) → [{ pair: [ownerA, ownerB], kind: 'cell' | 'tool' | 'self', a, b }]   every touching pair of pieces, one entry per owner pair
 *   cell.collides(q)   → boolean (stops at the first)       cell.pairCount (pairs tested per configuration)
 * Pairs never tested: two fixed obstacles, a piece against its own link, links joined by a joint (they touch by design), the tool against the
 * link that carries it and that link's parent, and every pair in `allowed`. DOM-free; imports geom.js, collide.js and lib/motion.
 */
import { Robot } from '../motion/robot.js';
import { readUrdf } from '../motion/urdf.js';
import { T_mul, T_ident, T_apply, problem } from '../motion/math.js';
import { buildBvh, meshMesh } from './collide.js';
import { readUrdfGeometry } from './geom.js';

const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

export class Cell {
  constructor({ robot, shapes = new Map(), base = T_ident(), obstacles = [], tool = null, allowed = [], toolLink = null, toolOffset = [0, 0, 0], tcp = {}, jointAccel = 2 } = {}) {
    this.robot = robot; this.base = base; this.obstacles = obstacles.slice(); this.tool = tool; this.allowedList = allowed.map((p) => p.slice());
    this.toolLink = toolLink || [...robot.links.keys()].pop(); this.toolOffset = toolOffset.slice();
    this.tcp = { v: 0.25, a: 1, w: 1, wa: 4, ...tcp }; this.jointAccel = jointAccel;
    this.shapes = shapes;
    this._rebuild();
  }
  /** Build the pieces and the list of pairs to test. Call again after changing obstacles, tool or allowed pairs. */
  _rebuild() {
    const allowed = new Set(this.allowedList.map(([a, b]) => key(a, b))), P = [];
    for (const [link, list] of this.shapes) list.forEach((s, i) => P.push({ id: link + '#' + i, owner: link, kind: 'robot', link, local: s.origin, bvh: buildBvh(s.mesh) }));
    for (const o of this.obstacles) P.push({ id: o.name, owner: o.name, kind: 'cell', world: o.T, bvh: buildBvh(o.mesh) });
    if (this.tool) P.push({ id: 'tool:' + this.tool.name, owner: 'tool:' + this.tool.name, kind: 'tool', link: this.tool.link, local: this.tool.T || T_ident(), bvh: buildBvh(this.tool.mesh) });
    const adjacent = new Set();
    for (const j of this.robot.joints) adjacent.add(key(j.parent, j.child));
    const parentOf = (l) => { const j = this.robot.parentJoint.get(l); return j ? j.parent : null; };
    this.pieces = P; this.pairs = [];
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j];
      if (a.kind === 'cell' && b.kind === 'cell') continue;
      if (a.owner === b.owner) continue;
      if (allowed.has(key(a.owner, b.owner))) continue;
      if (a.kind === 'robot' && b.kind === 'robot' && adjacent.has(key(a.link, b.link))) continue;
      const t = a.kind === 'tool' ? a : b.kind === 'tool' ? b : null, o = t === a ? b : a;
      if (t && o.kind === 'robot' && (o.link === t.link || o.link === parentOf(t.link))) continue;
      this.pairs.push([i, j, a.kind === 'robot' && b.kind === 'robot' ? 'self' : (t ? 'tool' : 'cell')]);
    }
  }
  get pairCount() { return this.pairs.length; }
  /** World pose of every piece for coordinates q. */
  poses(q) {
    const fk = this.robot.fk(q, this.base);
    return this.pieces.map((p) => (p.kind === 'cell' ? p.world : T_mul(fk.get(p.link), p.local)));
  }
  /** The tool point in the cell, for coordinates q. */
  toolPoint(q) { return T_apply(this.robot.pose(q, this.toolLink, this.base), this.toolOffset); }
  collisions(q, { first = false } = {}) {
    const out = [], seen = new Set(), T = this.poses(q);
    for (const [i, j, kind] of this.pairs) {
      const a = this.pieces[i], b = this.pieces[j], k = key(a.owner, b.owner);
      if (seen.has(k)) continue;
      const hit = meshMesh(a.bvh, T[i], b.bvh, T[j]);
      if (hit) { seen.add(k); out.push({ pair: [a.owner, b.owner], kind, a: a.id, b: b.id, tri: hit }); if (first) break; }
    }
    return out;
  }
  collides(q) { return this.collisions(q, { first: true }).length > 0; }
  /** Every owner name that can appear in a pair (links with shapes, obstacles, the tool). */
  owners() { return [...new Set(this.pieces.map((p) => p.owner))]; }
}

/** Shapes per link: the collision shapes when there are any, else the visual ones. */
export function shapesFromGeometry(links) {
  const out = new Map();
  for (const [link, list] of links) {
    const col = list.filter((s) => s.use === 'collision'), use = col.length ? col : list.filter((s) => s.use === 'visual');
    if (use.length) out.set(link, use.map((s) => ({ origin: s.origin, mesh: s.mesh, source: s.source })));
  }
  return out;
}

export function loadCell(urdfText, files = new Map(), opts = {}) {
  const r = readUrdf(urdfText), problems = r.problems.filter((p) => p.code !== 'geometry');
  if (!r.robot) return { cell: null, problems };
  const g = readUrdfGeometry(urdfText, files);
  for (const t of g.problems) problems.push(problem('robotcell.geometry', 'warning', t));
  const shapes = shapesFromGeometry(g.links);
  if (!shapes.size) problems.push(problem('robotcell.noshapes', 'warning', 'The URDF names no shapes for any link, so nothing can collide: add <collision> or <visual> shapes.'));
  return { cell: new Cell({ robot: r.robot, shapes, ...opts }), problems };
}
export { Robot };
