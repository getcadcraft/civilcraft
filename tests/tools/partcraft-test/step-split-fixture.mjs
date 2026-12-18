/* SPDX-License-Identifier: Apache-2.0 */
/**
 * step-split-fixture.mjs — MW.921: a small STEP file as another program might write it (hand made, AP214 entities): a 40 x 30 x 20
 * block with a 10 mm through hole whose wall is two half cylinders, and a top in two panels. `placement`: 'other' puts the second
 * half's surface at the far end of the axis, pointing back (the usual way two halves differ); 'same' writes both alike;
 * 'off' moves its axis by `off` mm (another surface, unless the file's stated uncertainty covers it).
 */
/** The shared entity writer: add, placements, shared straight edges, faces, and `done(name)` = the whole file's text. */
function writer(uncertainty) {
  const lines = [];
  let n = 0;
  const add = (s) => { lines.push(`#${++n}=${s};`); return '#' + n; };
  const num = (x) => { const s = String(x); return /[.e]/.test(s) ? s.replace('e', 'E').replace(/^(-?\d+)E/, '$1.E') : s + '.'; };
  const cp = (p) => add(`CARTESIAN_POINT('',(${p.map(num).join(',')}))`);
  const dir = (d) => add(`DIRECTION('',(${d.map(num).join(',')}))`);
  const place = (o, z, x) => add(`AXIS2_PLACEMENT_3D('',${cp(o)},${dir(z)},${dir(x)})`);
  const vmap = new Map();
  const vertex = (p) => { const k = p.join(','); if (!vmap.has(k)) vmap.set(k, add(`VERTEX_POINT('',${cp(p)})`)); return vmap.get(k); };
  const emap = new Map();
  const oe = (e, fwd) => add(`ORIENTED_EDGE('',*,*,${e},${fwd ? '.T.' : '.F.'})`);
  /** The straight edge a → b, shared with whoever already has it (then taken backwards). */
  const line = (a, b) => {
    const k = a.join(',') + '|' + b.join(','), r = b.join(',') + '|' + a.join(',');
    if (emap.has(k)) return [emap.get(k), true];
    if (emap.has(r)) return [emap.get(r), false];
    const d = b.map((x, i) => x - a[i]), l = Math.hypot(...d);
    const e = add(`EDGE_CURVE('',${vertex(a)},${vertex(b)},${add(`LINE('',${cp(a)},${add(`VECTOR('',${dir(d.map((x) => x / l))},1.)`)})`)},.T.)`);
    emap.set(k, e);
    return [e, true];
  };
  const loop = (edges) => add(`EDGE_LOOP('',(${edges.map(([e, f]) => oe(e, f)).join(',')}))`);
  const poly = (pts) => loop(pts.map((p, i) => line(p, pts[(i + 1) % pts.length])));
  const faces = [];
  const face = (bounds, surf, same) => faces.push(add(`ADVANCED_FACE('',(${bounds.map((l, i) => add(`${i ? 'FACE_BOUND' : 'FACE_OUTER_BOUND'}('',${l},.T.)`)).join(',')}),${surf},${same ? '.T.' : '.F.'})`));
  const plane = (o, z, x) => add(`PLANE('',${place(o, z, x)})`);

  const done = () => {
      const solid = add(`MANIFOLD_SOLID_BREP('block',${add(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
    const mm = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))'), rad = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))'), sr = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
    const unc = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(${num(uncertainty)}),${mm},'distance_accuracy_value','')`);
    const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`);
    add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${solid}),${ctx})`);
    return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('split-hole.step','',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  };
  return { add, num, place, vertex, line, oe, loop, poly, face, plane, done };
}

export function splitHoleStep({ placement = 'other', off = 0.002, uncertainty = 1e-7 } = {}) {
  const { add, num, place, vertex, line, loop, poly, face, plane, done } = writer(uncertainty);

  const C = [20, 15], R = 5;
  const A = (z) => [C[0] + R, C[1], z], B = (z) => [C[0] - R, C[1], z];
  const arc = (a, b, z) => add(`EDGE_CURVE('',${vertex(a)},${vertex(b)},${add(`CIRCLE('',${place([C[0], C[1], z], [0, 0, 1], [1, 0, 0])},${num(R)})`)},.T.)`);
  const t1 = arc(A(20), B(20), 20), t2 = arc(B(20), A(20), 20), b1 = arc(A(0), B(0), 0), b2 = arc(B(0), A(0), 0);   // all counter-clockwise seen from +z

  // the block; the top and the two sides it touches have a corner at x = 8, where the top is in two panels
  face([poly([[0, 0, 20], [8, 0, 20], [8, 30, 20], [0, 30, 20]])], plane([0, 0, 20], [0, 0, 1], [1, 0, 0]), true);
  face([poly([[8, 0, 20], [40, 0, 20], [40, 30, 20], [8, 30, 20]]), loop([[t2, false], [t1, false]])], plane([0, 0, 20], [0, 0, 1], [1, 0, 0]), true);
  face([poly([[0, 0, 0], [0, 30, 0], [40, 30, 0], [40, 0, 0]]), loop([[b1, true], [b2, true]])], plane([0, 0, 0], [0, 0, -1], [1, 0, 0]), true);
  face([poly([[0, 0, 0], [40, 0, 0], [40, 0, 20], [8, 0, 20], [0, 0, 20]])], plane([0, 0, 0], [0, -1, 0], [1, 0, 0]), true);
  face([poly([[40, 30, 0], [0, 30, 0], [0, 30, 20], [8, 30, 20], [40, 30, 20]])], plane([0, 30, 0], [0, 1, 0], [1, 0, 0]), true);
  face([poly([[0, 30, 0], [0, 0, 0], [0, 0, 20], [0, 30, 20]])], plane([0, 0, 0], [-1, 0, 0], [0, 1, 0]), true);
  face([poly([[40, 0, 0], [40, 30, 0], [40, 30, 20], [40, 0, 20]])], plane([40, 0, 0], [1, 0, 0], [0, 1, 0]), true);

  // the hole's wall: two half cylinders (their own outward is away from the axis: the face looks the other way, .F.)
  const vA = line(A(0), A(20))[0], vB = line(B(0), B(20))[0];
  const cyl = (p, r = R) => add(`CYLINDRICAL_SURFACE('',${p},${num(r)})`);
  const second = placement === 'same' ? place([C[0], C[1], 0], [0, 0, 1], [1, 0, 0])
    : placement === 'off' ? place([C[0] + off, C[1], 0], [0, 0, 1], [1, 0, 0]) : place([C[0], C[1], 20], [0, 0, -1], [1, 0, 0]);
  face([loop([[b1, false], [vA, true], [t1, true], [vB, false]])], cyl(place([C[0], C[1], 0], [0, 0, 1], [1, 0, 0])), false);
  face([loop([[b2, false], [vB, true], [t2, true], [vA, false]])], cyl(second), false);

  return done();
}

/** An L bracket (2 thick, 3 inside radius, 30 wide) whose bend is in two strips, one inside and one outside face each, the
 *  second strip's cylinders placed from the far end of the axis; the flat legs are in two panels too. */
export function splitBendStep({ uncertainty = 1e-7 } = {}) {
  const { add, num, place, vertex, line, loop, face, plane, done } = writer(uncertainty);
  const Q = [[25, 0], [5, 0], [0, 5], [0, 25], [2, 25], [2, 5], [5, 2], [25, 2]];   // (x, z); clockwise seen from -y
  const arcs = { 1: { r: 5, axis: 1, out: true }, 5: { r: 3, axis: -1, out: false } };
  const at = (i, y) => [Q[i % 8][0], y, Q[i % 8][1]];
  const cache = new Map();
  const side = (i, y) => {   // the profile's edge i at width y, from point i to point i + 1
    const k = i + ':' + y;
    if (!cache.has(k)) cache.set(k, arcs[i] ? [add(`EDGE_CURVE('',${vertex(at(i, y))},${vertex(at(i + 1, y))},${add(`CIRCLE('',${place([5, y, 5], [0, arcs[i].axis, 0], [1, 0, 0])},${num(arcs[i].r)})`)},.T.)`), true] : line(at(i, y), at(i + 1, y)));
    return cache.get(k);
  };
  const back = ([e, f]) => [e, !f];
  const ids = [0, 1, 2, 3, 4, 5, 6, 7];
  // the end caps: the y = 30 cap runs with the profile, the y = 0 cap against it (their edges go through the split at y = 15)
  face([loop(ids.map((i) => side(i, 30)))], plane([0, 30, 0], [0, 1, 0], [1, 0, 0]), true);
  face([loop(ids.slice().reverse().map((i) => back(side(i, 0))))], plane([0, 0, 0], [0, -1, 0], [1, 0, 0]), true);
  for (const [ya, yb, far] of [[0, 15, false], [15, 30, true]]) for (const i of ids) {
    const bounds = [loop([side(i, ya), line(at(i + 1, ya), at(i + 1, yb)), back(side(i, yb)), line(at(i, yb), at(i, ya))])];
    const a = at(i, ya), b = at(i + 1, ya);
    if (arcs[i]) face(bounds, add(`CYLINDRICAL_SURFACE('',${far ? place([5, 30, 5], [0, -1, 0], [1, 0, 0]) : place([5, 0, 5], [0, 1, 0], [1, 0, 0])},${num(arcs[i].r)})`), arcs[i].out);
    else { const d = [b[0] - a[0], 0, b[2] - a[2]], l = Math.hypot(d[0], d[2]); face(bounds, plane(a, [d[2] / l, 0, -d[0] / l], [0, 1, 0]), true); }
  }
  return done();
}
