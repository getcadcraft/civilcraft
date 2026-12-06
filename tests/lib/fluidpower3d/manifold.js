/* SPDX-License-Identifier: Apache-2.0 */
/**
 * manifold.js — manifold block: drills, ports and the checks that matter (FX.766 phase 3). DOM-free, mm, 64-bit numbers. No solid kernel:
 * a drill is a cylinder plus the 118 degree cone at its end, and the checks use exact geometry of those two shapes.
 *
 * Block frame: a box [0, sx] x [0, sy] x [0, sz]; faces '+X' '-X' '+Y' '-Y' '+Z' '-Z'. Face coordinates (u, v): X faces (y, z), Y faces (x, z), Z faces (x, y).
 * Drill { id, face, u, v, dia, depth, tip = 118, net?, through? }: starts on the face at (u, v), goes inward along the face normal for `depth`, then the cone of
 * length (dia / 2) / tan(tip / 2). `through: true` = a straight bore across the whole block (no cone), open on both faces.
 * Port { drill, diagramPort: "V1.P", net, thread, face? }: a drill that is a connection of the block.
 *
 *   manifoldCheck({ size, drills, ports, minWall = 3, stress, pressures, plugThreads }) → { joins, nets, components, problems, minWalls, plugs, drillList, aids }
 *   manifoldCsg({ size, drills }) → { block, cuts }      (cylinders only: the cone tips are NOT in the IFC body, said in the panel, but are in every check)
 *   manifoldStart({ ports, dia, pitch }) → { size, drills, ports }
 *   manifoldRecord({ tag, part, size, drills, ports, check, ... }) → { pset: 'CadCraft_Manifold', props, problems }
 *
 * Distances between two drills are exact distances between convex bodies (GJK on the analytic cylinder + cone, no polygon approximation), the wall to a block
 * face is exact. The "break-through width" of two meeting drills is an ESTIMATE (swept radii along the closest axis points): exact for a perpendicular crossing in the
 * cylinder parts, indicative near the tips. The wall-thickness line is an aid (t = p D / 2 S), not a pressure-vessel calculation.
 */
import { add, sub, mul, dot, unit, len, DEG, segSeg, convexDistance } from './geom.js';
import { problem, r2, say } from './words.js';

export const FACES = ['+X', '-X', '+Y', '-Y', '+Z', '-Z'];
const FACE = {
  '+X': { out: [1, 0, 0], axis: 0, sign: +1, uv: [1, 2], opposite: '-X' }, '-X': { out: [-1, 0, 0], axis: 0, sign: -1, uv: [1, 2], opposite: '+X' },
  '+Y': { out: [0, 1, 0], axis: 1, sign: +1, uv: [0, 2], opposite: '-Y' }, '-Y': { out: [0, -1, 0], axis: 1, sign: -1, uv: [0, 2], opposite: '+Y' },
  '+Z': { out: [0, 0, 1], axis: 2, sign: +1, uv: [0, 1], opposite: '-Z' }, '-Z': { out: [0, 0, -1], axis: 2, sign: -1, uv: [0, 1], opposite: '+Z' },
};
/** The point on a face for face coordinates (u, v). */
export function facePoint(face, size, u, v) {
  const f = FACE[face], p = [0, 0, 0];
  p[f.axis] = f.sign > 0 ? size[f.axis] : 0; p[f.uv[0]] = u; p[f.uv[1]] = v;
  return p;
}
/** Size of the face rectangle [u extent, v extent]. */
export const faceExtent = (face, size) => [size[FACE[face].uv[0]], size[FACE[face].uv[1]]];
export const faceNormal = (face) => FACE[face].out.slice();

/** Geometry of one drill: { S (start), a (unit inward axis), r, h (cylinder length), c (cone length), E (end), opens: [faces] }. */
export function drillGeom(d, size) {
  const f = FACE[d.face], a = mul(f.out, -1), r = d.dia / 2;
  const through = !!d.through, h = through ? size[f.axis] : d.depth;
  const tip = d.tip === undefined || d.tip === null ? 118 : d.tip;
  const c = through ? 0 : r / Math.tan((tip * DEG) / 2);
  const S = facePoint(d.face, size, d.u, d.v), E = add(S, mul(a, h + c));
  return { S, a, r, h, c, E, tip, through, opens: through ? [d.face, f.opposite] : [d.face] };
}

/** Support function (farthest point in direction dir) of the convex body cylinder + cone. */
function supportOf(g) {
  const { S, a, r, h, c } = g, top = add(S, mul(a, h)), E = g.E;
  return (dir) => {
    const t = sub(dir, mul(a, dot(dir, a))), tl = len(t), rim = tl > 1e-12 ? mul(t, r / tl) : [0, 0, 0];
    const cands = [add(S, rim), add(top, rim)];
    if (c > 0) cands.push(E);
    let best = cands[0], bv = dot(best, dir);
    for (const p of cands) { const v = dot(p, dir); if (v > bv) { bv = v; best = p; } }
    return best;
  };
}
const radiusAt = (g, x) => (x <= g.h ? g.r : g.c > 0 ? Math.max(0, g.r * (1 - (x - g.h) / g.c)) : g.r);

/** Distance between two drills (mm; 0 when they overlap or touch) and the overlap width estimate. */
export function drillGap(ga, gb) {
  const dist = convexDistance(supportOf(ga), supportOf(gb)).distance;
  if (dist > 1e-7) return { gap: dist, overlap: false, width: 0 };
  const ss = segSeg(ga.S, ga.E, gb.S, gb.E);
  const xa = ss.s * (ga.h + ga.c), xb = ss.t * (gb.h + gb.c);
  return { gap: 0, overlap: true, width: Math.max(0, radiusAt(ga, xa) + radiusAt(gb, xb) - ss.d) };
}

/** Wall between a drill and a block face plane (mm; negative = outside the block): the plane n.x = h, h = size on a + face and 0 on a - face. */
export function faceGap(g, face, size) {
  const f = FACE[face];
  return (f.sign > 0 ? size[f.axis] : 0) - dot(supportOf(g)(f.out), f.out);
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function manifoldCheck({ size, drills = [], ports = [], minWall = 3, stress = null, pressures = null, plugThreads = {} }) {
  const problems = [], about = (id) => [{ kind: 'drill', id }];
  const geoms = new Map(drills.map((d) => [d.id, drillGeom(d, size)]));
  const byId = new Map(drills.map((d) => [d.id, d]));
  const portOf = new Map();
  for (const p of ports) { if (!byId.has(p.drill)) { problems.push(problem('manifold.portNoDrill', 'error', { port: p.diagramPort, drill: p.drill })); continue; } portOf.set(p.drill, p); }
  const label = new Map();                                  // drill id -> explicit net (drill.net or its port's net)
  for (const d of drills) { const n = d.net || (portOf.get(d.id) && portOf.get(d.id).net) || null; label.set(d.id, n); }

  // block faces: out-of-block and wall to the outside
  const minWalls = [];
  for (const d of drills) {
    const g = geoms.get(d.id), sp = supportOf(g);
    for (const face of FACES) {
      if (g.opens.includes(face)) continue;
      const gp = (FACE[face].sign > 0 ? size[FACE[face].axis] : 0) - dot(sp(FACE[face].out), FACE[face].out);
      minWalls.push({ a: d.id, face, gap: gp });
      if (gp < -1e-9) problems.push(problem('manifold.outside', 'error', { a: d.id, why: say('fp3d.manifold.breakthrough', { face, amount: r2(-gp) }) }, about(d.id)));
      else if (gp < minWall - 1e-9) problems.push(problem('manifold.thinOutside', 'warning', { a: d.id, face, gap: r2(gp), min: minWall }, about(d.id)));
    }
  }

  // pairs
  const ids = drills.map((d) => d.id), joins = [], adj = new Map(ids.map((i) => [i, []]));
  const sphere = (g) => ({ c: mul(add(g.S, g.E), 0.5), r: len(sub(g.E, g.S)) / 2 + g.r });
  const sph = new Map(ids.map((i) => [i, sphere(geoms.get(i))]));
  const pairGaps = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const A = ids[i], B = ids[j], sa = sph.get(A), sb = sph.get(B);
    if (len(sub(sa.c, sb.c)) > sa.r + sb.r + Math.max(minWall, 0) + 1e-6) continue;       // far apart: the wall is larger than the minimum
    const gr = drillGap(geoms.get(A), geoms.get(B));
    if (gr.overlap) {
      const small = Math.min(byId.get(A).dia, byId.get(B).dia), partial = gr.width < small / 3 - 1e-9;
      joins.push({ a: A, b: B, width: gr.width, partial });
      adj.get(A).push(B); adj.get(B).push(A);
    } else pairGaps.push({ a: A, b: B, gap: gr.gap });
  }
  // components (union-find through the adjacency)
  const comp = new Map(); const components = [];
  for (const i of ids) if (!comp.has(i)) { const q = [i], members = []; comp.set(i, components.length); while (q.length) { const x = q.pop(); members.push(x); for (const y of adj.get(x)) if (!comp.has(y)) { comp.set(y, components.length); q.push(y); } } components.push(members.sort(cmp)); }

  // labels per component
  const compLabels = components.map((m) => [...new Set(m.map((i) => label.get(i)).filter(Boolean))].sort(cmp));
  const inferred = new Map(ids.map((i) => [i, label.get(i) || (compLabels[comp.get(i)].length === 1 ? compLabels[comp.get(i)][0] : null)]));
  const crossDone = new Set();
  for (const jn of joins) {
    const la = label.get(jn.a), lb = label.get(jn.b);
    if (la && lb && la !== lb) { problems.push(problem('manifold.crossDrill', 'error', { a: jn.a, b: jn.b, netA: la, netB: lb }, about(jn.a))); crossDone.add(comp.get(jn.a)); }
    if (jn.partial) problems.push(problem('manifold.partial', 'warning', { a: jn.a, b: jn.b, width: r2(jn.width) }, about(jn.a)));
  }
  components.forEach((m, ci) => {
    if (compLabels[ci].length > 1 && !crossDone.has(ci)) {
      // two nets in one passage without a directly labelled pair: walk from a drill of the first net to one of the second
      const start = m.find((i) => label.get(i) === compLabels[ci][0]), goal = m.find((i) => label.get(i) === compLabels[ci][1]);
      problems.push(problem('manifold.crossDrill', 'error', { a: start, b: goal, netA: compLabels[ci][0], netB: compLabels[ci][1] }, about(start)));
    }
    if (!m.some((i) => portOf.has(i)) && !compLabels[ci].length) for (const i of m) problems.push(problem('manifold.noNet', 'warning', { a: i }, about(i)));
  });

  // each net joined: all of its port drills in one component
  const nets = {};
  for (const p of ports) {
    if (!byId.has(p.drill) || !p.net) continue;
    const n = (nets[p.net] = nets[p.net] || { ports: [], drills: [], groups: 0, joined: true });
    n.ports.push(p.diagramPort); n.drills.push(p.drill);
  }
  for (const [net, n] of Object.entries(nets)) {
    const byComp = new Map(); n.drills.forEach((d, i) => { const c = comp.get(d); if (!byComp.has(c)) byComp.set(c, []); byComp.get(c).push(n.ports[i]); });
    n.groups = byComp.size; n.joined = byComp.size <= 1;
    if (!n.joined) problems.push(problem('manifold.netSplit', 'error', { net, ports: [...byComp.values()].map((g) => g.join(' + ')).join(' | ') }, [{ kind: 'net', id: net }]));
  }

  // walls between passages of different nets (not overlapping)
  for (const pg of pairGaps) {
    const la = inferred.get(pg.a), lb = inferred.get(pg.b);
    if (la && lb && la === lb) continue;
    minWalls.push(pg);
    if (pg.gap < minWall - 1e-9) problems.push(problem('manifold.thinWall', 'warning', { a: pg.a, b: pg.b, gap: r2(pg.gap), min: minWall }, about(pg.a)));
  }
  minWalls.sort((x, y) => x.gap - y.gap);

  // plugs: an opening on a face that is not a port
  const plugs = [];
  for (const d of drills) {
    const g = geoms.get(d.id), p = portOf.get(d.id);
    for (const face of g.opens) {
      const isPortFace = p && (p.face ? p.face === face : face === d.face);
      if (isPortFace) continue;
      plugs.push({ drill: d.id, face, dia: d.dia, thread: plugThreads[d.id] || '' });
      problems.push(problem('manifold.plug', 'info', { a: d.id, face }, about(d.id)));
    }
  }

  // aids
  const aids = [];
  if (stress && pressures) {
    for (const d of drills) {
      const net = inferred.get(d.id), p = net ? pressures[net] : null;
      if (!Number.isFinite(p)) continue;
      const t = (p * d.dia) / (2 * stress), wallOf = Math.min(Infinity, ...minWalls.filter((m) => m.a === d.id || m.b === d.id).map((m) => m.gap));
      aids.push({ drill: d.id, net, pressure: p, dia: d.dia, stress, t });
      problems.push(problem('manifold.estimate', 'info', { t: r2(t), p: r2(p / 1e5), d: d.dia, s: r2(stress / 1e6) }, about(d.id)));
      if (wallOf < t) problems.push(problem('manifold.belowEstimate', 'warning', { a: d.id, gap: r2(wallOf), t: r2(t) }, about(d.id)));
    }
  }

  const drillList = drills.map((d) => ({
    id: d.id, face: d.face, u: d.u, v: d.v, dia: d.dia, depth: d.through ? size[FACE[d.face].axis] : d.depth, tip: d.through ? null : (d.tip === undefined ? 118 : d.tip),
    net: inferred.get(d.id) || '', port: portOf.has(d.id) ? portOf.get(d.id).diagramPort : '', through: !!d.through,
    joins: joins.filter((j) => j.a === d.id || j.b === d.id).map((j) => (j.a === d.id ? j.b : j.a)).sort(cmp).join(', '),
  }));
  return { joins, nets, components, problems, minWalls: minWalls.slice(0, 40), plugs, drillList, aids, ok: !problems.some((p) => p.severity === 'error') };
}

/** Cylinders only, for the host's IFC writer (block minus each cylinder). `start` / `length` begin 1 mm outside the face for a clean boolean. */
export function manifoldCsg({ size, drills }) {
  const cuts = drills.map((d) => {
    const g = drillGeom(d, size), depth = g.h;
    return { id: d.id, origin: g.S, axis: g.a, radius: g.r, depth, start: sub(g.S, g.a), length: depth + 1, through: g.through };
  });
  return { block: { size: size.slice(), origin: [0, 0, 0] }, cuts };
}

/**
 * "Start from nets": one port drill per diagram port, in a row on the chosen face (default +Z), no galleries.
 * ports: [{ diagramPort, net, face? }]. The block is sized to hold the row with `pitch` between centres (default 3 x dia).
 */
export function manifoldStart({ ports, dia = 10, pitch = 0 }) {
  const P = pitch || 3 * dia, byFace = {};
  for (const p of ports) (byFace[p.face || '+Z'] = byFace[p.face || '+Z'] || []).push(p);
  const n = Math.max(1, ...Object.values(byFace).map((a) => a.length)), L = Math.max(P * (n + 1), 3 * P);
  const size = [L, L, L], drills = [], outPorts = [];
  for (const [face, list] of Object.entries(byFace)) {
    list.forEach((p, i) => {
      const id = 'D' + (drills.length + 1);
      drills.push({ id, face, u: P * (i + 1), v: L / 2, dia, depth: L / 2, tip: 118, net: p.net || undefined });
      outPorts.push({ drill: id, diagramPort: p.diagramPort, net: p.net, thread: '' });
    });
  }
  return { size, drills, ports: outPorts };
}

export function manifoldRecord({ tag = '', part = '', size, drills, ports, check, material = '', minWall = 3, stress = null }) {
  const props = {
    Tag: tag, Part: part, Nets: JSON.stringify(Object.keys(check ? check.nets : {})), Size: JSON.stringify(size), Material: material,
    Ports: JSON.stringify(ports), Drills: JSON.stringify(drills), MinWall: minWall, AllowableStress: stress,
    TableSource: 'entered',
  };
  return { pset: 'CadCraft_Manifold', props, problems: check ? check.problems : [] };
}
